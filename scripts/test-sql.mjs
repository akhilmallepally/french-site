// npm run test:sql: the SQL in real Postgres (PGlite: Postgres compiled to WebAssembly, a dev
// dependency, no server needed). It applies every migration in supabase/migrations from 0001 in
// order, then all of them again (each one must be safe to re-run), then supabase/tests/rls.sql,
// and fails on any error or if rls.sql doesn't end with "PASS: ALL RLS CHECKS PASSED".
// check:sql runs it too. Every SQL change must pass this before the owner is asked to run anything.
//
// Then supabase/tests/access-over-time.sql: has_access() through a subscription's life with an
// injected clock (rollout step 3), which must end with "PASS: ALL ACCESS-OVER-TIME CHECKS PASSED".
//
// What Supabase provides (the roles and the auth schema) is stood in for at the start, by
// scripts/sql-harness.mjs. Nothing else is faked: the migrations and the tests run as written.
import fs from "node:fs";
import path from "node:path";
import { migrationFiles, PGlite, readMigration, SUPABASE_STANDINS } from "./sql-harness.mjs";
import { BACKFILL_FILE, COUNTS_FILE, DELETE_FILE, readIndex, REGENERATE_COMMAND, staleBackfillFiles } from "./build-progress-backfill.mjs";

const root = process.cwd();
const readFile = (file) => fs.readFileSync(path.isAbsolute(file) ? file : path.join(root, file), "utf8");

const db = new PGlite();
let failed = 0;

async function run(label, sql, onNotice) {
  try {
    await db.exec(sql, onNotice ? { onNotice } : undefined);
    console.log(`OK    ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${label}: ${e.message}${e.where ? `\n      where: ${String(e.where).split("\n")[0]}` : ""}`);
  }
}

await run("Supabase stand-ins (roles, auth schema)", SUPABASE_STANDINS);
const migrations = migrationFiles();
for (const pass of ["", " (again)"]) {
  for (const m of migrations) await run(`${m}${pass}`, readMigration(m));
}

const notices = [];
await run("supabase/tests/rls.sql", fs.readFileSync(path.join(root, "supabase", "tests", "rls.sql"), "utf8"), (n) => notices.push(n.message));
const passes = notices.filter((n) => n.startsWith("PASS")).length;
if (!notices.includes("PASS: ALL RLS CHECKS PASSED")) {
  failed++;
  console.log(`FAIL  rls.sql did not reach "PASS: ALL RLS CHECKS PASSED" (last notice: ${notices.at(-1) ?? "none"})`);
}
const left = await db.query("select count(*)::int as n from auth.users");
if (left.rows[0].n !== 0) {
  failed++;
  console.log(`FAIL  rls.sql left ${left.rows[0].n} user(s) behind (it must end in ROLLBACK)`);
}

// Access over time: has_access() with an injected clock.
const timeNotices = [];
await run("supabase/tests/access-over-time.sql", fs.readFileSync(path.join(root, "supabase", "tests", "access-over-time.sql"), "utf8"), (n) => timeNotices.push(n.message));
const timePasses = timeNotices.filter((n) => n.startsWith("PASS")).length;
if (!timeNotices.includes("PASS: ALL ACCESS-OVER-TIME CHECKS PASSED")) {
  failed++;
  console.log(`FAIL  access-over-time.sql did not reach "PASS: ALL ACCESS-OVER-TIME CHECKS PASSED" (last notice: ${timeNotices.at(-1) ?? "none"})`);
}
const leftAfterTime = await db.query("select count(*)::int as n from auth.users");
if (leftAfterTime.rows[0].n !== 0) {
  failed++;
  console.log(`FAIL  access-over-time.sql left ${leftAfterTime.rows[0].n} user(s) behind (it must end in ROLLBACK)`);
}

// The preview test's clean-up (Prompt 82): it removes the second test account's subscriptions and
// payments, and leaves the lifetime test account's (and its own progress) alone.
{
  const second = "c0000000-0000-4000-8000-000000000001";
  const first = "c0000000-0000-4000-8000-000000000002";
  const seed = `
    insert into auth.users (id, email, aud, role) values
      ('${second}', 'GmailProgressTest+Subscription@gmail.com', 'authenticated', 'authenticated'),
      ('${first}', 'gmailprogresstest@gmail.com', 'authenticated', 'authenticated');
    insert into public.subscriptions (user_id, product, provider, provider_subscription_id, status, current_period_end)
      values ('${second}', 'lessons', 'dodo', 'sub_cleanup_a', 'refunded', now()), ('${second}', 'lessons', 'dodo', 'sub_cleanup_b', 'past_due', now()),
             ('${first}', 'lessons', 'dodo', 'sub_cleanup_keep', 'active', now() + interval '1 year');
    insert into public.subscription_payments (subscription_id, user_id, provider_payment_id, charge_type, status, amount)
      select s.id, s.user_id, 'pay_' || s.provider_subscription_id, 'new', 'succeeded', 1200 from public.subscriptions as s;
    insert into public.lesson_progress (user_id, lesson_id, status, best_score, best_total, last_run_at)
      values ('${second}', 'b1-cleanup-lesson', 'in_progress', 1, 5, now());`;
  await run("cleanup seed (two accounts)", seed);
  await run("supabase/cleanup/subscription-preview-test.sql", fs.readFileSync(path.join(root, "supabase", "cleanup", "subscription-preview-test.sql"), "utf8"));
  const after = await db.query(
    `select (select count(*)::int from public.subscriptions where user_id = '${second}') as subs,
            (select count(*)::int from public.subscription_payments where user_id = '${second}') as pays,
            (select count(*)::int from public.subscriptions where user_id = '${first}') as kept_subs,
            (select count(*)::int from public.subscription_payments where user_id = '${first}') as kept_pays,
            (select count(*)::int from public.lesson_progress where user_id = '${second}') as kept_progress`,
  );
  const a = after.rows[0];
  if (a.subs !== 0 || a.pays !== 0 || a.kept_subs !== 1 || a.kept_pays !== 1 || a.kept_progress !== 1) {
    failed++;
    console.log(`FAIL  the clean-up removed the wrong rows: ${JSON.stringify(a)}`);
  } else console.log("OK    the clean-up removed only the second account's subscriptions and payments");
  await run("cleanup: remove the seeded accounts", `delete from auth.users where id in ('${second}', '${first}');`);
}

// Progress v2 (Prompt 91): the backfill and its count check against fixtures with known results.
{
  const stale = staleBackfillFiles();
  if (stale.length) {
    failed++;
    console.log(`FAIL  ${stale.join(", ")} out of date with the content index. Run: ${REGENERATE_COMMAND}`);
  } else console.log("OK    the backfill files match the content index");

  const index = readIndex();
  const graded = (id) => index.lessons[id].exercises;
  const lessonIds = Object.keys(index.lessons).filter((id) => !index.lessons[id].kind && graded(id).length >= 10);
  const [L1, L2, L3, L4, L5, L6, L7] = lessonIds;
  const R1 = Object.keys(index.lessons).find((id) => index.lessons[id].kind === "reading");
  const n = (id) => graded(id).length;
  const U1 = "d0000000-0000-4000-8000-000000000001";
  const U2 = "d0000000-0000-4000-8000-000000000002";
  const at = (h) => `now() - interval '${h} hours'`;
  const answer = (u, lesson, exId, result, h) =>
    `('${u}', '${lesson}', '${exId}', ${result !== "incorrect"}, 2, 1, '${result}', ${at(h)})`;
  const answers = [];
  // L1, U1: answers only, 5 of the first 6 right (one correct-accents), the last one 3 hours ago.
  graded(L1).slice(0, 6).forEach((id, i) => answers.push(answer(U1, L1, id, i === 5 ? "incorrect" : i === 4 ? "correct-accents" : "correct", 3 + i)));
  // ...plus an exercise no longer in the content (ignored), and a lesson no longer in the content.
  answers.push(answer(U1, L1, `${L1}-ex999`, "correct", 1), answer(U1, "a1-removed-lesson", "a1-removed-lesson-ex001", "correct", 1));
  // L2, U1: answers only, every one right (the latest 5 hours ago): completed, n/n, at that time.
  graded(L2).forEach((id, i) => answers.push(answer(U1, L2, id, "correct", 5 + i)));
  // L3, U1: completed 8/10-ish record; every answer right: the best rises, completion stays.
  graded(L3).forEach((id) => answers.push(answer(U1, L3, id, "correct", 30)));
  // L4, U2: in-progress record 1/n; every answer right: completed at the latest answer, n/n.
  graded(L4).forEach((id) => answers.push(answer(U2, L4, id, "correct", 30)));
  // L5, U2: completed n/n record; worse answers: unchanged.
  graded(L5).slice(0, 2).forEach((id) => answers.push(answer(U2, L5, id, "correct", 30)));
  // R1, U2: a reading text's questions, 2 right.
  graded(R1).slice(0, 3).forEach((id, i) => answers.push(answer(U2, R1, id, i < 2 ? "correct" : "incorrect", 2)));
  const pass = (t) => Math.ceil((4 * t) / 5);
  const under = (t) => Math.floor((4 * t - 1) / 5);
  // L6, U2: in-progress record 1/n; exactly the pass mark right: completed with that real score.
  // L7, U2: answers only, one under the pass mark: in progress, that score.
  graded(L6).slice(0, pass(n(L6))).forEach((id) => answers.push(answer(U2, L6, id, "correct", 10)));
  graded(L7).slice(0, under(n(L7))).forEach((id) => answers.push(answer(U2, L7, id, "correct", 12)));
  const seed = `
    insert into auth.users (id, email, aud, role) values ('${U1}', 'v2-backfill-1@example.invalid', 'authenticated', 'authenticated'),
      ('${U2}', 'v2-backfill-2@example.invalid', 'authenticated', 'authenticated');
    insert into public.exercise_results (user_id, lesson_id, exercise_id, correct, attempts, correct_count, last_result, last_attempt_at) values
      ${answers.join(",\n      ")};
    insert into public.lesson_progress (user_id, lesson_id, status, best_score, best_total, last_run_at, completed_at, runs) values
      ('${U1}', '${L3}', 'completed', ${pass(n(L3))}, ${n(L3)}, ${at(48)}, ${at(50)}, 4),
      ('${U2}', '${L4}', 'in_progress', 1, ${n(L4)}, ${at(48)}, null, 2),
      ('${U2}', '${L5}', 'completed', ${n(L5)}, ${n(L5)}, ${at(48)}, ${at(48)}, 1),
      ('${U2}', '${L6}', 'in_progress', 1, ${n(L6)}, ${at(48)}, null, 2);`;
  await run("progress v2 backfill: seed two learners", seed);

  const counts = async () => Object.fromEntries((await db.query(readFile(COUNTS_FILE))).rows.map((r) => [r.n, Number(r.value)]));
  const snapshot = async () =>
    JSON.stringify((await db.query(`select * from public.lesson_progress where user_id in ('${U1}', '${U2}') order by user_id, lesson_id`)).rows);
  const expectEq = (label, got, want) => {
    if (JSON.stringify(got) === JSON.stringify(want)) console.log(`OK    ${label}`);
    else {
      failed++;
      console.log(`FAIL  ${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
    }
  };

  const before = await counts();
  const nine = (c) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => c[i]);
  // 2 learners; pairs L1 to L7 and R1; missing L1, L2, L7, R1; L3, L4, L6 below; 4 rows, 2 completed;
  // L2, L4, L6 pass and aren't completed.
  expectEq("count check before the backfill", nine(before), [2, 8, 4, 3, 4, 0, 2, 0, 3]);
  await run("supabase/backfill/progress-v2-backfill.sql", readFile(BACKFILL_FILE));
  const rows = Object.fromEntries(
    (await db.query(`select user_id, lesson_id, status, best_score, best_total, runs, extract(epoch from now() - completed_at)::int / 3600 as done_hours_ago,
                            extract(epoch from now() - last_run_at)::int / 3600 as hours_ago
                       from public.lesson_progress where user_id in ('${U1}', '${U2}')`)).rows.map((r) => [r.lesson_id, r]),
  );
  const pick = (r) => r && [r.status, r.best_score, r.best_total, r.runs, r.done_hours_ago, r.hours_ago];
  expectEq("answers only: a new row, last answers right, runs 0, the latest answer's time", pick(rows[L1]), ["in_progress", 5, n(L1), 0, null, 3]);
  expectEq("answers only, all right: completed with the real score, at the latest answer", pick(rows[L2]), ["completed", n(L2), n(L2), 0, 5, 5]);
  expectEq("answers only, one under the pass mark: in progress, that score", pick(rows[L7]), ["in_progress", under(n(L7)), n(L7), 0, null, 12]);
  expectEq("completed record, better answers: the best rises, completion, time and runs stay", pick(rows[L3]), ["completed", n(L3), n(L3), 4, 50, 48]);
  expectEq("in-progress record, all answers right: completed at the latest answer, n/n, time and runs stay", pick(rows[L4]), ["completed", n(L4), n(L4), 2, 30, 48]);
  expectEq("in-progress record, answers exactly at the pass mark: completed with that score, not capped", pick(rows[L6]), ["completed", pass(n(L6)), n(L6), 2, 10, 48]);
  expectEq("completed record, worse answers: unchanged", pick(rows[L5]), ["completed", n(L5), n(L5), 1, 48, 48]);
  expectEq("a reading text's questions make its record", pick(rows[R1]), ["in_progress", 2, n(R1), 0, null, 2]);
  expectEq("exercises and lessons no longer in the content are ignored", rows["a1-removed-lesson"], undefined);

  const once = await snapshot();
  await run("supabase/backfill/progress-v2-backfill.sql (again)", readFile(BACKFILL_FILE));
  expectEq("running the backfill twice changes nothing", await snapshot(), once);
  const after = await counts();
  expectEq("count check after the backfill", nine(after), [2, 8, 0, 0, 8, 4, 5, 0, 0]);

  // Step 2 (Prompt 92): the guarded deletion. A new answer arrives (an old tab) for a lesson with no
  // record; a trigger makes the backfill miss it, so the guard must stop and delete nothing.
  const answerRows = async () => (await db.query("select count(*)::int as n from public.exercise_results")).rows[0].n;
  const L8 = lessonIds[7];
  await run("progress v2 delete: a late answer for a lesson with no record", `insert into public.exercise_results
      (user_id, lesson_id, exercise_id, correct, attempts, correct_count, last_result, last_attempt_at) values ${answer(U1, L8, graded(L8)[0], "correct", 1)};
    create function public.test_skip_insert() returns trigger language plpgsql as $$ begin return null; end; $$;
    create trigger test_skip_insert before insert on public.lesson_progress for each row
      when (new.lesson_id = '${L8}') execute function public.test_skip_insert();`);
  const seeded = await answerRows();
  const deleteSqlText = readFile(DELETE_FILE);
  let guardError = "";
  try {
    await db.exec(deleteSqlText);
  } catch (e) {
    guardError = e.message;
    await db.exec("rollback;").catch(() => {});
  }
  expectEq(
    "progress-v2-delete.sql: the guard stops on a missing record and deletes nothing",
    [/count rows 3, 4 and 9 must all be 0, got 1, 0 and 0/.test(guardError), await answerRows()],
    [true, seeded],
  );
  await run("progress v2 delete: remove the trigger", "drop trigger test_skip_insert on public.lesson_progress; drop function public.test_skip_insert();");
  let left = null;
  try {
    left = (await db.exec(deleteSqlText)).at(-1).rows;
    console.log("OK    supabase/backfill/progress-v2-delete.sql");
  } catch (e) {
    failed++;
    console.log(`FAIL  supabase/backfill/progress-v2-delete.sql: ${e.message}`);
  }
  const l8 = (await db.query(`select status, best_score, runs from public.lesson_progress where user_id = '${U1}' and lesson_id = '${L8}'`)).rows[0];
  expectEq(
    "progress-v2-delete.sql folds the late answer in, deletes every row and reports 0",
    [await answerRows(), l8 && [l8.status, l8.best_score, l8.runs], left?.[0]?.exercise_results_rows],
    [0, ["in_progress", 1, 0], 0],
  );
  const kept = await snapshot();
  await run("supabase/backfill/progress-v2-delete.sql (again)", deleteSqlText);
  expectEq("running the deletion twice changes nothing", await snapshot(), kept);
  expectEq("count check after the deletion", nine(await counts()), [0, 0, 0, 0, 9, 5, 5, 0, 0]);
  await run("progress v2 backfill: remove the seeded learners", `delete from auth.users where id in ('${U1}', '${U2}');`);
}

// 0015 on a database that already has progress, then its rollback and a re-run.
{
  const up = new PGlite();
  const exec = async (label, sql) => {
    try {
      await up.exec(sql);
      console.log(`OK    0015 upgrade: ${label}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  0015 upgrade: ${label}: ${e.message}`);
    }
  };
  const runsOf = async () => (await up.query("select lesson_id, runs from public.lesson_progress order by lesson_id")).rows.map((r) => `${r.lesson_id}:${r.runs}`).join(" ");
  const U = "e0000000-0000-4000-8000-000000000001";
  await exec("stand-ins", SUPABASE_STANDINS);
  for (const m of migrations.filter((m) => m < "0015")) await exec(m, readMigration(m));
  await exec("an existing row", `insert into auth.users (id) values ('${U}');
    insert into public.lesson_progress (user_id, lesson_id, status, best_score, best_total, last_run_at) values ('${U}', 'old-row', 'in_progress', 1, 5, now() - interval '1 day');`);
  await exec("0015", readMigration("0015_progress_runs.sql"));
  await exec("a backfilled row", `insert into public.lesson_progress (user_id, lesson_id, status, best_score, best_total, last_run_at) values ('${U}', 'zz-new-row', 'in_progress', 1, 5, now());`);
  await exec("0015 again", readMigration("0015_progress_runs.sql"));
  const counted = await runsOf();
  if (counted !== "old-row:1 zz-new-row:0") {
    failed++;
    console.log(`FAIL  0015 upgrade: existing rows get 1, new rows 0, a re-run changes neither (got ${counted})`);
  } else console.log("OK    0015 upgrade: existing rows get runs 1, new rows 0, and a re-run changes neither");
  const claims = `select set_config('request.jwt.claims', '{"sub":"${U}","role":"authenticated"}', false); set role authenticated;`;
  const applyRun = async (key, at) => {
    const r = await up.query(`select public.apply_progress('[{"key":"${key}","kind":"run","lessonId":"old-row","score":2,"total":5,"runAt":"${at}"}]'::jsonb) as r`);
    return r.rows[0].r;
  };
  await exec("rollback/0015_progress_runs.sql", readFile(path.join("supabase", "rollback", "0015_progress_runs.sql")));
  await exec("rollback again", readFile(path.join("supabase", "rollback", "0015_progress_runs.sql")));
  const cols = (await up.query("select count(*)::int as n from information_schema.columns where table_name = 'lesson_progress' and column_name = 'runs'")).rows[0].n;
  await up.exec(claims);
  const old = await applyRun("r1", new Date(Date.now() - 3600_000).toISOString());
  await up.exec("reset role;");
  if (cols !== 0 || old.applied?.[0] !== "r1") {
    failed++;
    console.log(`FAIL  0015 rollback: the column is dropped and the 0006 apply_progress() works (columns ${cols}, reply ${JSON.stringify(old)})`);
  } else console.log("OK    0015 rollback: runs dropped, and the 0006 apply_progress() works again");
  await exec("0015 after its rollback", readMigration("0015_progress_runs.sql"));

  // 0016 (Prompt 92): the deletion refuses to run before it; after it, per-question entries are
  // acknowledged and write nothing; its rollback writes them again.
  const answerCount = async () => (await up.query("select count(*)::int as n from public.exercise_results")).rows[0].n;
  await exec("an old answer", `insert into public.exercise_results (user_id, lesson_id, exercise_id, correct, attempts, correct_count, last_result, last_attempt_at)
    values ('${U}', 'old-row', 'old-row-ex001', true, 1, 1, 'correct', now() - interval '1 day');`);
  let early = "";
  try {
    await up.exec(readFile(DELETE_FILE));
  } catch (e) {
    early = e.message;
    await up.exec("rollback;").catch(() => {});
  }
  if (!/run migration 0016 first/.test(early) || (await answerCount()) !== 1) {
    failed++;
    console.log(`FAIL  progress-v2-delete.sql before 0016: it must refuse and delete nothing (got "${early}")`);
  } else console.log("OK    progress-v2-delete.sql before 0016: refused, nothing deleted");
  await exec("0016", readMigration("0016_progress_no_answers.sql"));
  const at = new Date(Date.now() - 3600_000).toISOString();
  const oldEntries = JSON.stringify([
    { key: "a1", kind: "attempt", lessonId: "old-row", exerciseId: "old-row-ex002", result: "correct", attemptedAt: at, addAttempts: 1, addCorrect: 1 },
    { key: "a2", kind: "import-exercise", lessonId: "old-row", exerciseId: "old-row-ex001", lastResult: "incorrect", lastAttemptedAt: at, attempts: 9, correct: 1 },
    { key: "a3", kind: "attempt", lessonId: "Bad Lesson", result: "maybe" },
  ]);
  const applyOld = async () => {
    await up.exec(claims);
    const r = (await up.query(`select public.apply_progress('${oldEntries}'::jsonb) as r`)).rows[0].r;
    await up.exec("reset role;");
    return r;
  };
  const afterSwap = await applyOld();
  const rowAfter = (await up.query("select attempts from public.exercise_results where exercise_id = 'old-row-ex001'")).rows[0]?.attempts;
  if (JSON.stringify(afterSwap) !== JSON.stringify({ applied: ["a1", "a2", "a3"], rejected: [] }) || (await answerCount()) !== 1 || rowAfter !== 1) {
    failed++;
    console.log(`FAIL  0016: per-question entries must be acknowledged and write nothing (reply ${JSON.stringify(afterSwap)}, rows ${await answerCount()})`);
  } else console.log("OK    0016: attempt and import-exercise entries (even malformed) are acknowledged and write nothing");
  await exec("progress-v2-delete.sql after 0016", readFile(DELETE_FILE));
  const emptied = await answerCount();
  await exec("rollback/0016_progress_no_answers.sql", readFile(path.join("supabase", "rollback", "0016_progress_no_answers.sql")));
  await exec("rollback 0016 again", readFile(path.join("supabase", "rollback", "0016_progress_no_answers.sql")));
  const afterRollback = await applyOld();
  const written = await answerCount();
  if (emptied !== 0 || written !== 2 || afterRollback.rejected?.length !== 1) {
    failed++;
    console.log(`FAIL  0016 rollback: the deletion empties the table, then the 0015 function writes answers again (emptied ${emptied}, written ${written}, reply ${JSON.stringify(afterRollback)})`);
  } else console.log("OK    progress-v2-delete.sql empties the table; 0016 rollback: the 0015 apply_progress() writes answers again");
  await exec("0016 after its rollback", readMigration("0016_progress_no_answers.sql"));
  await up.close();
}

// 0017 (placement result) on a database that already has a profile, then its rollback and a re-run.
{
  const up = new PGlite();
  const problems = [];
  const exec = async (label, sql) => {
    try {
      await up.exec(sql);
    } catch (e) {
      problems.push(`${label}: ${e.message}`);
    }
  };
  const columns = async () =>
    (await up.query("select attname from pg_catalog.pg_attribute where attrelid = 'public.profiles'::regclass and attname like 'placement%' and not attisdropped order by attname")).rows
      .map((r) => r.attname)
      .join(" ");
  const U = "e0000000-0000-4000-8000-000000000017";
  await exec("stand-ins", SUPABASE_STANDINS);
  for (const m of migrations.filter((m) => m < "0017")) await exec(m, readMigration(m));
  await exec("an existing learner", `insert into auth.users (id) values ('${U}');`);
  await exec("0017", readMigration("0017_placement.sql"));
  await exec("0017 again", readMigration("0017_placement.sql"));
  const before = (await up.query(`select placement_level, placement_taken_at from public.profiles where id = '${U}'`)).rows[0];
  if (!before || before.placement_level !== null || before.placement_taken_at !== null) problems.push(`the existing profile has no result after 0017 (got ${JSON.stringify(before)})`);
  await exec(
    "the learner saves a result",
    `select set_config('request.jwt.claims', '{"sub":"${U}","role":"authenticated"}', false); set role authenticated;
     update public.profiles set placement_level = 'B1', placement_taken_at = now() where id = '${U}'; reset role;`,
  );
  const saved = (await up.query(`select placement_level from public.profiles where id = '${U}'`)).rows[0]?.placement_level;
  if (saved !== "B1") problems.push(`the learner's own update didn't save B1 (got ${saved})`);
  await exec("rollback/0017_placement.sql", readFile(path.join("supabase", "rollback", "0017_placement.sql")));
  await exec("rollback 0017 again", readFile(path.join("supabase", "rollback", "0017_placement.sql")));
  if ((await columns()) !== "") problems.push(`the rollback left columns: ${await columns()}`);
  await exec("0017 after its rollback", readMigration("0017_placement.sql"));
  if ((await columns()) !== "placement_level placement_taken_at") problems.push(`0017 after its rollback: columns ${await columns()}`);
  await up.close();
  if (problems.length) {
    failed++;
    console.log(`FAIL  0017 upgrade and rollback: ${problems.join("; ")}`);
  } else console.log("OK    0017: an existing profile starts empty, the learner saves a result, the rollback drops both columns, and a re-run adds them back");
}

// 0018 (founder spots in any currency) on a database with purchases, then its rollback and a re-run.
// Seeded: usd 800 active, cad 1364 active, eur 799 refunded, a manual test grant (usd 801, active).
// 0005's rule counts only the usd one (99 left); 0018 counts usd and cad (98), never the manual or
// refunded ones.
{
  const up = new PGlite();
  const problems = [];
  const exec = async (label, sql) => {
    try {
      await up.exec(sql);
    } catch (e) {
      problems.push(`${label}: ${e.message}`);
    }
  };
  const left = async () => (await up.query("select public.get_founder_spots_left('lessons') as n")).rows[0]?.n;
  const ids = ["f0000000-0000-4000-8000-000000000181", "f0000000-0000-4000-8000-000000000182", "f0000000-0000-4000-8000-000000000183", "f0000000-0000-4000-8000-000000000184"];
  await exec("stand-ins", SUPABASE_STANDINS);
  for (const m of migrations.filter((m) => m < "0018")) await exec(m, readMigration(m));
  await exec(
    "purchases",
    `insert into auth.users (id) values ${ids.map((id) => `('${id}')`).join(", ")};
     insert into public.purchases (user_id, product, status, provider, provider_order_id, amount, currency, refunded_at) values
       ('${ids[0]}', 'lessons', 'active', 'dodo', 'pay_usd', 800, 'usd', null),
       ('${ids[1]}', 'lessons', 'active', 'dodo', 'pay_cad', 1364, 'cad', null),
       ('${ids[2]}', 'lessons', 'refunded', 'dodo', 'pay_eur', 799, 'eur', now()),
       ('${ids[3]}', 'lessons', 'active', 'dodo', 'manual-test-access-${ids[3]}', 801, 'usd', null);`,
  );
  const before = await left();
  if (before !== 99) problems.push(`before 0018 (0005's rule) expected 99 left, got ${before}`);
  await exec("0018", readMigration("0018_founder_spots_any_currency.sql"));
  await exec("0018 again", readMigration("0018_founder_spots_any_currency.sql"));
  const after = await left();
  if (after !== 98) problems.push(`after 0018 expected 98 left (usd and cad counted), got ${after}`);
  await exec("as anon", "set role anon; select public.get_founder_spots_left('lessons'); reset role;");
  await exec("cap 1", "update public.pricing_settings set founder_cap = 1 where product = 'lessons';");
  if ((await left()) !== 0) problems.push(`with founder_cap 1 and 2 taken expected 0, got ${await left()}`);
  await exec("cap 100", "update public.pricing_settings set founder_cap = 100 where product = 'lessons';");
  await exec("rollback/0018", readFile(path.join("supabase", "rollback", "0018_founder_spots_any_currency.sql")));
  await exec("rollback 0018 again", readFile(path.join("supabase", "rollback", "0018_founder_spots_any_currency.sql")));
  if ((await left()) !== 99) problems.push(`after the rollback expected 99 left (0005's rule), got ${await left()}`);
  await exec("0018 after its rollback", readMigration("0018_founder_spots_any_currency.sql"));
  if ((await left()) !== 98) problems.push(`0018 after its rollback expected 98 left, got ${await left()}`);
  await up.close();
  if (problems.length) {
    failed++;
    console.log(`FAIL  0018 upgrade and rollback: ${problems.join("; ")}`);
  } else console.log("OK    0018: a CAD founder purchase takes a spot, manual and refunded ones don't, never below 0, the rollback restores 0005's rule, and a re-run fixes it again");
}

// The full undo, then a clean re-apply: rollback_all.sql really removes everything the migrations made.
await run("supabase/rollback/rollback_all.sql", fs.readFileSync(path.join(root, "supabase", "rollback", "rollback_all.sql"), "utf8"));
const leftover = await db.query(
  "select count(*)::int as n from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'",
);
if (leftover.rows[0].n !== 0) {
  failed++;
  console.log(`FAIL  rollback_all.sql left ${leftover.rows[0].n} table(s) in public`);
}
for (const m of migrations) await run(`${m} (after the rollback)`, readMigration(m));
await db.close();

console.log(
  failed
    ? `\n${failed} problem(s).`
    : `\nSQL runs in Postgres: ${migrations.length} migrations applied twice, rls.sql ${passes} PASS checks, access-over-time.sql ${timePasses}, nothing left behind.`,
);
process.exit(failed ? 1 : 0);
