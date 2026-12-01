// Writes the progress v2 backfill, its count check and the guarded deletion (docs/plans/progress-v2.md,
// sections 2.3 and 9) from lib/generated/progress-index.json:
//   supabase/backfill/progress-v2-backfill.sql  folds exercise_results into lesson_progress
//   supabase/backfill/progress-v2-counts.sql    the count check, run before and after the backfill
//   supabase/backfill/progress-v2-delete.sql    step 2: the backfill once more, a guard on count rows
//                                               3, 4 and 9, then every exercise_results row deleted
// Run: npm run build:progress-backfill (after npm run build:progress-index). Plain Node, no
// dependencies. test:sql fails when the committed files don't match the index, and runs both files
// against fixtures in Postgres (PGlite).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
export const INDEX_FILE = path.join(root, "lib", "generated", "progress-index.json");
export const BACKFILL_FILE = path.join(root, "supabase", "backfill", "progress-v2-backfill.sql");
export const COUNTS_FILE = path.join(root, "supabase", "backfill", "progress-v2-counts.sql");
export const DELETE_FILE = path.join(root, "supabase", "backfill", "progress-v2-delete.sql");
export const REGENERATE_COMMAND = "npm run build:progress-backfill";

const sqlText = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** One VALUES row per lesson or reading text: its id and its graded exercises' number suffixes. */
function contentValues(index) {
  const rows = [];
  for (const [lessonId, lesson] of Object.entries(index.lessons)) {
    if (!lesson.exercises.length) continue;
    const nums = lesson.exercises.map((id) => {
      const m = id.startsWith(`${lessonId}-ex`) ? /^\d{1,6}$/.exec(id.slice(lessonId.length + 3)) : null;
      if (!m) throw new Error(`${id} is not ${lessonId}-ex<digits>`);
      return m[0];
    });
    rows.push(`    (${sqlText(lessonId)}, ${sqlText(`{${nums.join(",")}}`)}::text[])`);
  }
  return rows.join(",\n");
}

/** The CTEs both files share: the content, each learner's candidate per lesson, and its effective score. */
function sharedCtes(index) {
  return `with content (lesson_id, nums) as (
  values
${contentValues(index)}
),
-- Every graded exercise in the current content, with its lesson.
exercises as (
  select c.lesson_id, c.lesson_id || '-ex' || n.num as exercise_id
    from content as c
    cross join lateral pg_catalog.unnest(c.nums) as n (num)
),
-- Per learner and lesson: exercises whose last answer was accepted, and the latest answer time.
-- Rows for exercises no longer in the content are left out by the join.
candidates as (
  select er.user_id, e.lesson_id,
         (pg_catalog.count(*) filter (where er.last_result in ('correct', 'correct-accents')))::int as score,
         pg_catalog.max(er.last_attempt_at) as answered_at
    from public.exercise_results as er
    join exercises as e on e.exercise_id = er.exercise_id
   group by er.user_id, e.lesson_id
),
-- Out of the lesson's graded exercise count, never capped. passes: the pass mark of isCompleted()
-- (score / total >= 0.8); a lesson not yet completed whose answers pass is completed (Prompt 92).
effective as (
  select c.user_id, c.lesson_id, c.answered_at, c.score, pg_catalog.cardinality(t.nums) as total,
         c.score * 5 >= pg_catalog.cardinality(t.nums) * 4 as passes
    from candidates as c
    join content as t on t.lesson_id = c.lesson_id
)`;
}

/** The backfill: one INSERT ... ON CONFLICT statement, ending with ";". */
function backfillStatement(index) {
  return `${sharedCtes(index)}
insert into public.lesson_progress as lp
  (user_id, lesson_id, status, best_score, best_total, last_run_at, completed_at, runs)
select e.user_id, e.lesson_id, case when e.passes then 'completed' else 'in_progress' end,
       e.score, e.total, e.answered_at, case when e.passes then e.answered_at end, 0
  from effective as e
on conflict (user_id, lesson_id) do update set
  best_score = case when excluded.best_score::bigint * lp.best_total > lp.best_score::bigint * excluded.best_total
                    then excluded.best_score else lp.best_score end,
  best_total = case when excluded.best_score::bigint * lp.best_total > lp.best_score::bigint * excluded.best_total
                    then excluded.best_total else lp.best_total end,
  status = case when lp.status = 'completed' then lp.status else excluded.status end,
  completed_at = case when lp.status = 'completed' then lp.completed_at else excluded.completed_at end
where excluded.best_score::bigint * lp.best_total > lp.best_score::bigint * excluded.best_total
   or (lp.status <> 'completed' and excluded.status = 'completed');`;
}

// Count rows 3, 4 and 9 (section 3.1): the count check shows them; the deletion's guard needs all three at 0.
const ROW3 = `(select pg_catalog.count(*) from effective as e
          where not exists (select 1 from public.lesson_progress as lp where lp.user_id = e.user_id and lp.lesson_id = e.lesson_id))`;
const ROW4 = `(select pg_catalog.count(*) from effective as e
           join public.lesson_progress as lp on lp.user_id = e.user_id and lp.lesson_id = e.lesson_id
          where lp.best_score::bigint * e.total < e.score::bigint * lp.best_total)`;
const ROW9 = `(select pg_catalog.count(*) from effective as e
          where e.passes
            and not exists (select 1 from public.lesson_progress as lp
                             where lp.user_id = e.user_id and lp.lesson_id = e.lesson_id and lp.status = 'completed'))`;

export function backfillSql(index) {
  return `-- supabase/backfill/progress-v2-backfill.sql
-- GENERATED by scripts/build-progress-backfill.mjs from lib/generated/progress-index.json. Don't edit:
-- run ${REGENERATE_COMMAND}.
--
-- Progress v2 backfill (docs/plans/progress-v2.md, section 2.3). Folds each learner's per-question
-- rows (exercise_results) into one lesson_progress row per lesson or reading text, best-of:
--   * the score: graded exercises (current content) whose LAST answer was accepted, out of the
--     lesson's graded exercise count; rows for exercises no longer in the content are ignored;
--   * the score is stored as it is, never capped; it passes at score / total >= 0.8 (isCompleted);
--   * no lesson_progress row yet: one is made with that score, last_run_at = the latest answer and
--     runs = 0; completed, with completed_at = the latest answer, if the score passes;
--   * a row exists: the score replaces the best only if its ratio is strictly higher. A row not yet
--     completed whose answers pass becomes completed, completed_at = the latest answer. A completed
--     row keeps its completion; last_run_at and runs never change.
-- exercise_results itself is not changed. Running it again changes nothing, unless new answers
-- arrived (old tabs), which it then folds in too.
--
-- Run it in the Supabase SQL editor AFTER migration 0015 and the deploy, between two runs of
-- supabase/backfill/progress-v2-counts.sql. It is one statement, so it applies whole or not at all.
-- It reports "Success. No rows returned"; the count check shows the result.

${backfillStatement(index)}
`;
}

export function countsSql(index) {
  return `-- supabase/backfill/progress-v2-counts.sql
-- GENERATED by scripts/build-progress-backfill.mjs from lib/generated/progress-index.json. Don't edit:
-- run ${REGENERATE_COMMAND}.
--
-- The progress v2 count check (docs/plans/progress-v2.md, section 3.1). Read-only. Run it in the
-- Supabase SQL editor after migration 0015, once before the backfill and once after it, and compare
-- the "value" column with "expected".

${sharedCtes(index)},
report (n, what, value, expected) as (
  values
    (1, 'learners with exercise_results rows',
        (select pg_catalog.count(distinct er.user_id) from public.exercise_results as er), 'for information'),
    (2, '(learner, lesson) pairs with answers to current exercises',
        (select pg_catalog.count(*) from effective), 'for information'),
    (3, 'pairs with no lesson_progress row',
        ${ROW3},
        'after the backfill: 0'),
    (4, 'pairs whose stored best is below the answers'' score',
        ${ROW4},
        'after the backfill: 0'),
    (5, 'lesson_progress rows',
        (select pg_catalog.count(*) from public.lesson_progress), 'after = before + row 3 before'),
    (6, 'lesson_progress rows with runs = 0 (made by the backfill)',
        (select pg_catalog.count(*) from public.lesson_progress as lp where lp.runs = 0), 'after = before + row 3 before'),
    (7, 'completed lessons',
        (select pg_catalog.count(*) from public.lesson_progress as lp where lp.status = 'completed'), 'after = before + row 9 before'),
    (8, 'rows whose best passes but that are not completed',
        (select pg_catalog.count(*) from public.lesson_progress as lp
          where lp.status <> 'completed' and lp.best_score * 5 >= lp.best_total * 4), 'always 0'),
    (9, 'pairs whose answers pass, lesson not completed',
        ${ROW9},
        'after the backfill: 0')
)
select r.n, r.what, r.value, r.expected from report as r order by r.n;
`;
}

export function deleteSql(index) {
  return `-- supabase/backfill/progress-v2-delete.sql
-- GENERATED by scripts/build-progress-backfill.mjs from lib/generated/progress-index.json. Don't edit:
-- run ${REGENERATE_COMMAND}.
--
-- Progress v2, step 2 (docs/plans/progress-v2.md, section 9): deletes every row of exercise_results.
-- The empty table stays. One transaction, so it applies whole or not at all:
--   1. it refuses unless migration 0016 is in place (apply_progress() no longer writes the table);
--   2. it runs the backfill (progress-v2-backfill.sql) once more, for any answer that arrived since;
--   3. it refuses, and deletes nothing, unless rows 3, 4 and 9 of the count check
--      (progress-v2-counts.sql) are all 0;
--   4. it deletes every row of exercise_results.
-- Run it in the Supabase SQL editor after 0016. It ends with one row: exercise_results_rows = 0.
-- Running it again is harmless (nothing is left to fold in or delete).

begin;

do $guard$
begin
  if pg_catalog.to_regclass('public.exercise_results') is null
     or pg_catalog.to_regprocedure('public.apply_progress(jsonb)') is null
     or pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.apply_progress(jsonb)'::regprocedure), 'public.exercise_results') > 0 then
    raise exception 'progress-v2-delete: run migration 0016 first (apply_progress() still writes exercise_results). Nothing was deleted.';
  end if;
end;
$guard$;

${backfillStatement(index)}

do $guard$
declare
  v_missing bigint;
  v_below bigint;
  v_not_completed bigint;
begin
${sharedCtes(index)}
  select ${ROW3},
         ${ROW4},
         ${ROW9}
    into v_missing, v_below, v_not_completed;
  if v_missing <> 0 or v_below <> 0 or v_not_completed <> 0 then
    raise exception 'progress-v2-delete: count rows 3, 4 and 9 must all be 0, got %, % and %. Nothing was deleted.',
      v_missing, v_below, v_not_completed;
  end if;
end;
$guard$;

delete from public.exercise_results;

commit;

select pg_catalog.count(*) as exercise_results_rows from public.exercise_results;
`;
}

/** The three files as they should be: [path, text]. */
export function backfillFiles(index) {
  return [
    [BACKFILL_FILE, backfillSql(index)],
    [COUNTS_FILE, countsSql(index)],
    [DELETE_FILE, deleteSql(index)],
  ];
}

export const readIndex = () => JSON.parse(fs.readFileSync(INDEX_FILE, "utf8"));

/** Files that don't match the index (line ends compared as LF). */
export function staleBackfillFiles(index = readIndex()) {
  return backfillFiles(index)
    .filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== text)
    .map(([file]) => path.relative(root, file));
}

// CLI (skipped when another script imports this file).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [file, text] of backfillFiles(readIndex())) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    console.log(`Wrote ${path.relative(root, file)} (${Math.round(text.length / 1024)} KB)`);
  }
}
