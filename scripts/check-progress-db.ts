// Checks progress sync against the real database with a dedicated TEST account (never a learner's).
// It runs the same path as syncProgressAction after the session check: the validator, runSync, then
// apply_progress and the read-back through lib/progress-db.ts (the queries the action uses). Only the
// session differs: a password sign-in instead of the site's cookie.
//
// Progress v2, step 2 (docs/plans/progress-v2.md): needs migrations 0015 and 0016. It checks one
// record per lesson with its run count (runs), that per-question entries from old tabs are
// acknowledged and written nowhere (by the server code and by apply_progress itself), and the
// run-count rules.
//
// PowerShell (values for the test account only; .env.local supplies the Supabase URL and key):
//   $env:PROGRESS_TEST_EMAIL = "progress-test@example.com"
//   $env:PROGRESS_TEST_PASSWORD = "..."
//   npm run check:progress-db
// It stops if the account already has progress rows, so it never writes into an account that holds
// real progress; add -- --reuse to run anyway. When it started empty, it deletes its own rows at the
// end through the account's session (the delete grants RLS allows); with --reuse it leaves them.
//
// Prints PASS or FAIL per check and exits 1 on any failure.
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { deleteAllRows, progressDb, readAllRows } from "../lib/progress-db.ts";
import { rowsToProgress, runSync } from "../lib/progress-sync.ts";
import type { ProgressIndexData, SyncItem } from "../lib/progress-validate.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const email = process.env.PROGRESS_TEST_EMAIL;
const password = process.env.PROGRESS_TEST_PASSWORD;
const reuse = process.argv.includes("--reuse");

if (!url || !key || !email || !password) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (from .env.local), PROGRESS_TEST_EMAIL and PROGRESS_TEST_PASSWORD.");
  process.exit(2);
}

const INDEX: ProgressIndexData = JSON.parse(fs.readFileSync(path.join(process.cwd(), "lib", "generated", "progress-index.json"), "utf8"));

let failed = 0;
function check(ok: boolean, what: string, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}: ${what}${!ok && detail !== undefined ? ` (${JSON.stringify(detail)})` : ""}`);
  if (!ok) failed++;
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: signIn, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
if (signInError || !signIn.user) {
  console.error(`Sign-in failed for the test account: ${signInError?.code ?? signInError?.message ?? "no user"}`);
  process.exit(2);
}
const userId = signIn.user.id;
const db = progressDb(supabase, userId);
const ms = (offset: number) => new Date(Date.now() + offset).toISOString();

/** The account's exercise_results rows, read with RLS: none are written since 0016. */
async function answerRows(): Promise<{ exercise_id: string; attempts: number }[]> {
  const { data, error } = await supabase.from("exercise_results").select("exercise_id, attempts").eq("user_id", userId);
  if (error) throw error;
  return data ?? [];
}

let before;
try {
  before = await readAllRows(supabase, userId);
} catch (error) {
  console.error(`Reading the account's progress failed (${(error as { code?: string }).code ?? "unknown"}). Have migrations 0015 and 0016 run?`);
  process.exit(2);
}
const answersBefore = (await answerRows()).length;
const existing = before.lessons.length + before.writing.length + answersBefore;
if (existing && !reuse) {
  console.error(`The test account already has ${existing} progress row(s). Delete them with the SQL in docs/progress-log.md ("Progress step 4"), or pass --reuse.`);
  process.exit(2);
}

// Real ids from the content index (the lessons that share the slug "review-work" included).
const ex1 = "a2-review-work-ex001";
const ex2 = "b1-review-work-ex001";
const lesson = "a2-review-work";
const imported = "b1-review-work";
const writingLesson = Object.entries(INDEX.lessons).find(([, l]) => l.writingTask)!;
const writingId = writingLesson[1].writingTask!;
const runAt = ms(-60_000);
const firstPass = ms(-120_000);

const batch = [
  // An old tab's per-question entries: acknowledged, written nowhere.
  { key: "e:1", kind: "attempt", lessonId: lesson, exerciseId: ex1, result: "correct", attemptedAt: ms(-50_000), addAttempts: 2, addCorrect: 1 },
  { key: "e:2", kind: "import-exercise", lessonId: imported, exerciseId: ex2, lastResult: "incorrect", lastAttemptedAt: ms(-40_000), attempts: 3, correct: 1 },
  // Two runs merged into one entry: the best, the newest time, the first passing time.
  { key: "l:1", kind: "run", lessonId: lesson, score: 11, total: 12, runAt, addRuns: 2, completedAt: firstPass },
  { key: "il:1", kind: "import-lesson", lessonId: imported, bestScore: 3, bestTotal: 14, lastRunAt: ms(-90_000), runs: 5 },
  { key: "w:1", kind: "writing", lessonId: writingLesson[0], exerciseId: writingId, checked: [2, 0], doneAt: ms(-30_000) },
  // Rejected by the validator, never sent: a writing task named under another lesson, and an unknown id.
  { key: "bad:1", kind: "writing", lessonId: imported, exerciseId: writingId, checked: [], doneAt: ms(-30_000) },
  { key: "bad:2", kind: "run", lessonId: "a1-no-such-lesson", score: 1, total: 2, runAt },
];

const ctx = { userId, index: INDEX, nowMs: Date.now(), db };
const first = await runSync({ expectedUserId: userId, items: batch }, ctx);
check(first.status === "ok", "sync returns ok", first);
if (first.status === "ok") {
  check(JSON.stringify([...first.applied].sort()) === JSON.stringify(["e:1", "e:2", "il:1", "l:1", "w:1"]), "the three stored entries are applied and the two old answers acknowledged", first.applied);
  const codes = Object.fromEntries(first.rejected.map((r) => [r.key, r.code]));
  check(codes["bad:1"] === "wrong_lesson" && codes["bad:2"] === "unknown_id", "the two bad entries are rejected with their codes", first.rejected);
  const r = first.rows;
  check(JSON.stringify(r.exercises) === "{}", "the reply carries no per-question records (an old tab's parser still finds the key)", r.exercises);
  const l = r.lessons[lesson];
  check(l?.bestScore === 11 && l?.runs === 2 && l?.completedAt === firstPass && l?.lastCompletedAt === runAt, "run: best, 2 runs, completion at the first pass, time to the millisecond", l);
  check(r.lessons[imported]?.runs === 5 && r.lessons[imported]?.bestScore === 3 && !r.lessons[imported]?.completedAt, "import-lesson: its run count, not completed", r.lessons[imported]);
  check(JSON.stringify(r.writingTasks?.[writingId]?.checked) === "[0,2]", "writing row: ticks deduplicated and sorted, no text", r.writingTasks?.[writingId]);
}
check((await answerRows()).length === answersBefore, "an old tab's answers are not written to exercise_results", await answerRows());

// apply_progress itself (0016) acknowledges per-question entries and writes nothing, even if a
// client sends them straight to it.
const oldDirect = (await db.apply([batch[0] as unknown as SyncItem, { ...batch[1], key: "e:3" } as unknown as SyncItem])) as { applied?: string[] };
check(
  JSON.stringify(oldDirect?.applied) === JSON.stringify(["e:1", "e:3"]) && (await answerRows()).length === answersBefore,
  "apply_progress itself acknowledges old answers and writes nothing (migration 0016)",
  oldDirect,
);

// Idempotent: the same batch again changes nothing (a resent run isn't counted twice).
const again = await runSync({ expectedUserId: userId, items: batch.slice(0, 5) }, ctx);
check(again.status === "ok" && again.rows.lessons[lesson]?.runs === 2 && again.rows.lessons[imported]?.runs === 5, "resending the same entries changes nothing", again.status === "ok" ? again.rows.lessons : again);

// A newer run without addRuns (an old tab's) counts once; an older, better run improves the best only.
const later = await runSync({ expectedUserId: userId, items: [{ key: "l:2", kind: "run", lessonId: imported, score: 2, total: 14, runAt: ms(-10_000) }] }, ctx);
check(later.status === "ok" && later.rows.lessons[imported]?.runs === 6, "a newer run without addRuns adds one run", later.status === "ok" ? later.rows.lessons[imported] : later);
const older = await runSync({ expectedUserId: userId, items: [{ key: "l:3", kind: "run", lessonId: imported, score: 14, total: 14, runAt: ms(-100_000) }] }, ctx);
const o = older.status === "ok" ? older.rows.lessons[imported] : undefined;
check(o?.runs === 6 && o?.bestScore === 14 && !!o?.completedAt, "an older run sent late improves the best and completion, not the count", o);

// apply_progress's own checks, called directly (as anyone with a session could).
const direct = (await db.apply([{ key: "f:1", kind: "run", lessonId: lesson, score: 1, total: 2, runAt: ms(25 * 3600_000) }])) as { rejected?: { key: string; code: string }[] };
check(direct?.rejected?.[0]?.code === "future_time", "apply_progress itself rejects a time 25 h ahead", direct);
const zero = (await db.apply([{ key: "f:2", kind: "run", lessonId: lesson, score: 1, total: 2, runAt, addRuns: 0 }])) as { rejected?: { key: string; code: string }[] };
check(zero?.rejected?.[0]?.code === "bad_count", "apply_progress itself rejects addRuns 0", zero);

// Whole-payload rejections write nothing.
const withText = await runSync({ expectedUserId: userId, items: [{ ...batch[4], key: "w:2", text: "Mon texte." }] }, ctx);
check(withText.status === "invalid" && withText.code === "unexpected_field", "a writing entry with text is refused whole", withText);
const otherUser = await runSync({ expectedUserId: "00000000-0000-4000-8000-000000000000", items: batch.slice(0, 1) }, ctx);
check(otherUser.status === "wrong-user", "another user's payload is refused", otherUser);

// The whole-user read (getProgressAction's query) matches, with no per-question records.
const all = rowsToProgress(await readAllRows(supabase, userId));
check(
  JSON.stringify(all.exercises) === "{}" && all.lessons[lesson]?.runs === 2 && all.lessons[imported]?.runs === 6 && !!all.writingTasks?.[writingId],
  "the whole-user read returns the lesson records, with runs, and no answers",
  all,
);

if (!existing) {
  await deleteAllRows(supabase, userId);
  const left = await readAllRows(supabase, userId);
  check(left.lessons.length + left.writing.length + (await answerRows()).length === 0, "the test rows are deleted again (through the account's own session), and no answer rows exist");
} else console.log("--reuse: the test rows are left in place.");

await supabase.auth.signOut();
console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll progress database checks PASSED");
process.exit(failed ? 1 : 0);
