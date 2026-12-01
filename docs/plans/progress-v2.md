# Progress v2: one record per lesson and per reading text (plan, Prompt 90)

Status: step 1 built and run (Prompt 91, section 8). Step 2 built (Prompt 92, section 9 has what was built and your steps). The 14-day wait and the CSV copy were skipped (answer 11).

## Decisions (owner, Prompt 90, final)

1. The server stores one record per lesson and per reading text: best score (score/total), completed (passed) with its date, last attempt time and the attempt count. No per-question records on the server.
2. A record is saved whenever the learner finishes a lesson's or text's exercises, at any score. "Completed" is set once they pass.
3. Per-question details stay in the learner's browser only.
4. The existing per-question rows in `exercise_results` fill the per-lesson records first (best-of). Then they're deleted to free the space.

## Owner's answers to the open questions (Prompt 91, final)

5. **Backfill score:** a question counts as right if its **last** answer was right (`correct` or `correct-accents`).
6. **Completion (changed in Prompt 92, final):** a lesson not already completed whose last answers reach the pass mark (`isCompleted`: score / total ≥ 0.8) is marked completed by the backfill, with its real score and the time of its latest answer as the completion date. A capped score is never stored. Lessons already completed keep their completion. (Prompt 91's rule, lowering such a score under the pass mark, is withdrawn.)
7. **Writing tasks** stay in their own table, `writing_task_progress`. Nothing about them changes.
8. **Delete, don't drop:** step 2 deletes the old rows of `exercise_results` and keeps the empty table for now. Before deleting, you export a CSV copy (section 8.3).
9. **Wait 14 days** after the step 1 deploy before step 2.
10. **Accepted:** "Started, not finished" (and review cards from an unfinished lesson) is counted per device.

## Owner's decision before step 2 (Prompt 92, final)

11. **No wait, no CSV copy.** The backfill ran and its counts were right (before: rows 3 = 2, 4 = 11, 5 = 33, 7 = 26, 9 = 5; after: 3 = 0, 4 = 0, 5 = 35, 6 = 2, 7 = 31, 8 = 0, 9 = 0). With only a few test-heavy accounts holding per-question rows, step 2 goes ahead at once, without the 14-day wait (answer 9) and without the CSV export (answer 8 and section 8.3). The empty table is still kept for now.

## 1. Audit: per-question data today, and what each part uses instead

"Per-question data" means `ProgressData.exercises` in the browser (attempts, correct count, last result, time per exercise id) and `exercise_results` on the server. C2 writing tasks (`writing_task_progress`) are per exercise too; see section 2.4.

### Server

| Where | What it does with per-question data today | v2 |
|---|---|---|
| `exercise_results` (0002, 0006) | One row per user per exercise, 6,000 cap | Backfilled into `lesson_progress`; its rows deleted in step 2, the empty table kept (answer 8) |
| `apply_progress()` (0006) | `attempt` and `import-exercise` entries write `exercise_results` | Step 1: still accepted and written, for old outboxes. Step 2: acknowledged as applied, nothing written |
| RLS and grants (0003, 0006) | select and delete own rows on `exercise_results` | Go with the table |
| lib/progress-validate.ts | Checks `attempt` and `import-exercise` entries against the index's exercise ids | Keeps accepting both kinds (old outboxes). New: `run` takes an optional `addRuns`, `import-lesson` an optional `runs` |
| lib/progress-sync.ts | `Rows.exercises`, the read-back of touched exercise rows, `exercises` in the reply | Reply keeps `exercises: {}` (an old tab's parser expects the key) and stops reading the table |
| lib/progress-db.ts | Reads `exercise_results` (some and all), deletes them on reset | Reads `lesson_progress` (with `runs`) and `writing_task_progress`. Reset still deletes the rows of all three tables |
| app/actions/progress.ts | sync, get and reset through the above | Unchanged signatures |
| lib/generated/progress-index.json | Exercise ids per lesson (255 KB, server only) | Step 2: lesson id, kind, graded-exercise count and writing-task id (about 30 KB). The backfill uses the counts |
| scripts/validate-content.ts | Warns at 80% of the 6,000 exercise cap | Exercise cap removed; lesson cap (600) stays; new check: at most one writing task per lesson |
| scripts/check-progress-db.ts | Writes and reads back exercise rows | Checks lesson rows with `runs`, and that `attempt` entries write nothing (after step 2) |
| supabase/tests/rls.sql, scripts/test-sql.mjs, supabase/tests/access-over-time.sql | Policies and caps on `exercise_results` | Updated per step (section 6) |
| e2e/progress.spec.ts, reading.spec.ts, review.spec.ts | Count or delete `exercise_results` rows | Expect none from new code; clean up `lesson_progress` |
| e2e/production-smoke.spec.ts | Step 4 expects exercise rows > 0 | Expects the lesson row with `runs` ≥ 1 and no exercise rows |
| e2e/subscription-preview.spec.ts | Expects exercise results kept after access ends | Expects lesson rows kept |
| docs/db-setup.md, docs/plans/progress.md §4 and §13.4 | Describe the table and its size | Updated in step 2 |

### Browser

| Where | Today | v2 |
|---|---|---|
| components/exercise-player.tsx | `recordAttempt` on every answer, `recordRun` at the end of a full run | Unchanged calls. `recordAttempt` becomes local only |
| lib/progress-core.ts (LocalProgressStore) | `exercises` in `parlons-progress-v1` | Unchanged (signed-out data is local anyway) |
| lib/progress-store.ts (SupabaseProgressStore) | `recordAttempt` updates the cache and queues an `attempt` entry; snapshots merge `rows.exercises` into the cache | Writes the answer to the account's local detail (section 4), queues nothing. `recordRun` queues a `run` entry with `addRuns` |
| lib/progress-outbox.ts | `attempt` and `import-exercise` entries and their keys; the import queues exercise entries | New entries: `run`, `import-lesson`, `writing` only. Old `attempt` and `import-exercise` entries found in an outbox are applied to local detail and removed, never sent |
| lib/progress-merge.ts | `applyAttempt`, `applyExerciseImport`, `mergeExercises` | Kept for local detail. New: `runs` in `applyLesson` and `mergeLessons` |
| lib/progress-summary.ts | "Started, not finished" and Continue use answer times | Same, from local detail plus lesson records. A lesson started but not finished on another device isn't listed here (decision 2) |
| lib/review-scheduler.ts `practisedLessons` | Lessons with an answer or a run | Same rule on local detail plus lesson records. On a new device, only finished lessons add review cards until the learner practises there |
| components/reading-body.tsx | Uses ExercisePlayer with the text's id | No change (same path as lessons) |
| /progress, /practice, /reading lists, lesson badges | Lesson records only | No change; they also show `runs` if wanted (not planned) |

Nothing reads another learner's data, and no screen needs per-question data from the server.

## 2. Data

### 2.1 The per-lesson record

`lesson_progress` already holds most of decision 1. Step 1 adds one column, `runs` (writing tasks stay in their own table, answer 7):

| Column | Type | Rule |
|---|---|---|
| user_id, lesson_id | uuid, text (1 to 120) | Primary key, unchanged |
| best_score, best_total | int | 1 ≤ total ≤ 1,000, 0 ≤ score ≤ total, unchanged |
| status, completed_at | text, timestamptz | "completed" once a run passes (80%), dated by the first passing run, unchanged |
| last_run_at | timestamptz | The last attempt time: the latest finished run (for a backfilled answers-only row, the latest answer) |
| **runs** | int, 0 to 100,000, default 0 | **New.** Finished runs (the attempt count). 0 only for a row the backfill made from answers |
| updated_at | timestamptz | Unchanged |

Merge rules in `apply_progress` (and the same in lib/progress-merge.ts for the cache):

- **Best:** a strictly higher ratio replaces the best (cross-multiplied); a tie keeps the stored one. Unchanged.
- **Completed:** the earliest completion wins; it's never removed. Unchanged.
- **Last attempt:** the later time wins. Unchanged.
- **Runs:** a `run` entry adds its `addRuns` (1 by default, so an old tab's entry counts once) only when its `runAt` is later than the stored `last_run_at`. A resent entry has the same time, so it's counted once. An `import-lesson` entry takes the larger of the two counts (its `runs`, 1 by default: a local record exists only after a finished run). This is the rule `exercise_results.attempts` uses today. Its known limit: a run made offline on one device and sent after a later run from another device still improves the best score and completion, but isn't counted. The count is approximate; the score, completion and dates are exact.
- Two runs before a flush share one pending entry: `addRuns` adds up; the entry carries the best score, the newest time and, as `completedAt`, the first passing time (so merging never moves a completion later).
- Old tabs send runs as `import-lesson` without `runs`: a new row then gets 1, an existing row keeps its count.

Limits per learner: 600 lesson rows (unchanged; the content uses 356, that's 326 lessons and 30 reading texts, 59%); runs up to 100,000 per row; 200 entries and 128 KiB per call, as now. The 6,000 exercise cap goes with the table.

### 2.2 Reading

Reading texts already use `lesson_progress`, keyed by their permanent ids (`reading-<level>-<words>`), and the index marks them `kind: "reading"`. They keep exactly that. Their questions (180 today) leave `exercise_results` like any other exercise. Nothing else changes for reading.

### 2.3 The backfill (decision 4)

For each learner and each lesson or text with rows in `exercise_results`:

- **Candidate score:** the lesson's graded exercises (from the content index, current content) whose last result is accepted (`correct` or `correct-accents`), out of the lesson's graded exercise count. Rows for exercise ids no longer in the content are ignored.
- **Candidate time:** the latest `last_attempt_at` of those rows.
- **Completion from answers (answer 6):** the candidate score is stored as it is, never capped. If it passes and the lesson isn't completed yet, the record becomes completed, `completed_at` = candidate time.
- **Merge, best-of:**
  - no record yet: create one with the candidate score, `last_run_at` = candidate time, `runs` = 0; completed (at the candidate time) if it passes, else in progress;
  - a record already exists: the candidate replaces the best only if its ratio is strictly higher; a record not yet completed whose candidate passes becomes completed at the candidate time; a completed record keeps its completion; `last_run_at` and `runs` never change.
- Existing rows get `runs = 1` in 0015: each one came from at least one finished run. Earlier counts weren't kept (`lesson_scores` was dropped in 0006, empty).
- The graded exercises come from a generated SQL values list (scripts/build-progress-backfill.mjs, from the index; `npm run build:progress-backfill`). test:sql fails when the files are out of date with the index, and runs them on fixtures.
- It's idempotent: running it twice changes nothing the second time. It's one statement, so it applies whole or not at all.
- **Old tabs:** answers an old tab still sends after the deploy are written to `exercise_results` and folded in the same way by a later run. Step 2 runs it once more, in the same transaction as the deletion.

### 2.4 C2 writing tasks

`writing_task_progress` stays as it is (answer 7): 25 tasks at most per learner, the same table, the same `writing` entries and merge rules. Text is never stored, as now.

## 3. The safe order

At every point a learner's progress is in at least one place the running code reads.

1. **0015 (additive), run by you, before the deploy.** It adds `runs` (existing rows get 1) and replaces `apply_progress` with a version that accepts every current entry kind plus `addRuns` and `completedAt` on a run and `runs` on an import. `attempt` and `import-exercise` are still written to `exercise_results`; writing entries are unchanged. The old deployed code works unchanged against it: same function name and input, same tables.
2. **Deploy step 1 code.** New tabs send only `run`, `import-lesson` and `writing`. Answers stay in the browser. The server stops reading `exercise_results`; its reply keeps an empty `exercises`.
   - Old tabs: after a deploy their server-action ids may no longer exist, and they then pause sync until the next page load (lib/progress-store.ts, "server action not found"). Their outbox stays in localStorage. On that next load the new code reads it: `run` entries are sent (counted once), and `attempt` and `import-exercise` entries go into local detail and leave the outbox. If an old tab can still reach the server, its per-question entries are written to `exercise_results` as before, and the backfill picks them up.
3. **Backfill, run by you** (supabase/backfill/progress-v2-backfill.sql). It ends with the count report (section 3.1). Re-running is harmless.
4. **Wait 14 days** (answer 9), then check the counts again.
5. **Export, then 0016, run by you after checking the counts.** First the CSV copy of `exercise_results` (section 8.3). Then 0016, in one transaction: `apply_progress` stops writing per-question data (those entries are acknowledged as applied); the backfill runs again; a guard stops the whole file if any check in 3.1 fails; then the rows of `exercise_results` are deleted. The empty table stays (answer 8); `writing_task_progress` is untouched (answer 7). Deleting rows marks their space reusable for the table; it isn't returned to the database until a `vacuum full public.exercise_results`, which step 2 will offer as an optional step.

### 3.1 Count report (part of the backfill and of 0016's guard)

supabase/backfill/progress-v2-counts.sql, read-only, one table of 9 rows (n, what, value, expected):

1. learners with `exercise_results` rows;
2. (learner, lesson) pairs with answers to current exercises;
3. of those pairs, how many have no `lesson_progress` row (**0 after the backfill**);
4. how many have a stored best below the answers' score, as section 2.3 computes it (**0 after**);
5. `lesson_progress` rows (after = before + row 3's "before" value);
6. rows with `runs = 0`, the ones the backfill made (after = before + row 3's "before" value);
7. completed lessons (after = before + row 9's "before" value: answer 6);
8. rows whose best passes but that aren't completed (**always 0**);
9. pairs whose answers pass but whose lesson isn't completed (**0 after**).

## 4. The browser

- **Stays local:** all per-question detail (attempts, correct count, last result, time).
  - Signed out: in `parlons-progress-v1`, as now.
  - Signed in: in the account's own local key, `parlons-progress-v1:local:<userId>`. It exists already for "signed in with sync off", and it's shown only while that account is signed in. Server snapshots never overwrite it.
  - At sign-out it's kept, like the outbox, never shown to anyone else, because the server has no copy to restore it from. (Today the synced cache is deleted at sign-out; that stays true for the cache.)
- **Synced cache** `parlons-progress-v1:u:<userId>`: lesson records only (plus the writing fields). It gets about 20 times smaller for a heavy learner.
- **Outbox:** keys only for lessons and writing tasks, so it's bounded by twice the lesson count (712 entries) instead of twice the exercise count. Old `attempt` and `import-exercise` entries are moved into local detail on first load, as in section 3, step 2.
- **Import at sign-in** (the claim and the marker are unchanged): signed-out lesson records go as `import-lesson` entries (with `runs`), writing tasks as `writing`. Signed-out per-question detail is merged locally into the account's local detail, and nothing per-question is sent. The account's own local key (sync off) is merged the same way, and no longer deleted after import.
- **Reads** combine the lesson records (cache) and the local detail into the same `ProgressData` shape, so components don't change.
- **Old local data:** read as today. Nothing is deleted from the browser by v2.

## 5. Storage

Per-row sizes from docs/plans/progress.md §4 (about 270 B per exercise row, 250 B per lesson row, 310 B per writing row, including indexes and dead versions). v2 lesson rows are about 260 B (the `runs` column; about 300 B for the 25 rows with a writing task).

| | Before | After |
|---|---|---|
| Typical learner (20 A1 lessons, 240 answers) | 240 × 270 + 20 × 250 ≈ **70 KB** | 20 × 260 ≈ **5 KB** |
| Heavy learner (everything: 4,800 questions incl. 180 reading, 356 lessons and texts, 25 writing tasks) | 1.30 MB + 89 KB + 8 KB ≈ **1.39 MB** | 356 × 260 + 25 × 310 ≈ **100 KB** |
| 1,000 typical learners | **70 MB** | **5 MB** |
| 1,000 heavy learners | **1.39 GB** (2.8 times the free plan's 500 MB) | **100 MB** |

The "after" figures hold once the deleted rows' space is reused or returned by `vacuum full` (answer 8).

- After v2, review cards are the larger table: about 69 KB for a typical learner and 1.1 MB for one with every card (docs/plans/review.md). They aren't part of this plan.
- New per-learner limits: 600 lesson rows, 100,000 runs per row; writing tasks as now (200 rows, 10 ticks); no exercise cap after step 2.
- Measure with the SQL in docs/plans/progress.md §13.4 before step 1 and after step 2.

## 6. Tests

- **Backfill (test:sql, PGlite):** answers only → new record with the right score, total, time and `runs` 0; answers only and passing → completed, real score, completed at the latest answer (answer 6); answers only, one under the pass mark → in progress; completed record plus better answers → best replaced, completion, time and runs unchanged; in-progress record plus passing answers → completed at the latest answer with the real score (also exactly at the pass mark), time and runs unchanged; record plus worse answers → unchanged; exercises no longer in the content → ignored; a reading text's questions → its record; running twice → no change; the count report on a fixture with known numbers (step 1, done); 0016's guard stops on a missing row and deletes nothing (step 2).
- **Old entries from old tabs:** after 0015, `attempt` and `import-exercise` are written as today; after 0016 they're acknowledged as applied and nothing is written; a `run` without `addRuns` counts once; a resent run counts once; an older run from another device improves the best but not the count.
- **Sync (test:progress):** a full run sends one `run` entry and no `attempt`; answers land in the local detail only; two runs before a flush send `addRuns: 2`; a snapshot never removes local detail; an old outbox with `attempt` entries is moved to local detail and never sent; the reply's empty `exercises` is accepted by the old parser (a fixture of the current client code).
- **Import (test:progress):** signed-out lesson records are sent with `runs`; signed-out answers are merged into the account's local detail and not sent; the claim and the marker as today; local detail is kept at sign-out and never shown to another account.
- **Summary and review:** "Started, not finished" and `practisedLessons` read local detail plus records; on a fresh browser only records count.
- **e2e (test:progress-e2e):** progress.spec and reading.spec expect a `lesson_progress` row with `runs` 1, then 2 after a second run, and no `exercise_results` rows from the new code; per-question state survives a reload on the same browser.
- **prod smoke and subscription preview:** step 4 checks the lesson row and `runs`; "progress kept after access ends" counts lesson rows.
- **RLS (supabase/tests/rls.sql):** policies on the new column are the table's own; the run-count rules (step 1, done); after 0016, old entries write nothing (step 2).
- Full checks after each step.

## 7. Rollout

Two prompts, with your SQL runs between them:

1. **Prompt A (step 1):** 0015 and its rollback, the backfill SQL with the count report, the new client and server code, the tests above, and docs. You then: run 0015 → deploy → run the backfill and read its counts → wait.
2. **Prompt B (step 2):** 0016 (function swap, final backfill, guard, deletion of the rows after your CSV copy), the slimmer index, removal of the old-entry code paths that write per-question data, test and doc updates (db-setup, the progress plan's size section, project-state). You run 0016 after checking the counts, then deploy.

The open questions were answered in Prompt 91 (answers 5 to 10 at the top).

## 8. Step 1 as built (Prompt 91)

### 8.1 What changed

- **SQL:** supabase/migrations/0015_progress_runs.sql and supabase/rollback/0015_progress_runs.sql; supabase/backfill/progress-v2-backfill.sql and progress-v2-counts.sql, generated by scripts/build-progress-backfill.mjs. rls.sql checks the `runs` column and the count rules; test:sql runs the backfill and the count check on fixtures (every case in section 6), 0015 on a database with rows, its rollback and a re-run.
- **Server:** lib/progress-validate.ts (`addRuns` and `completedAt` on run, `runs` on import-lesson), lib/progress-sync.ts and lib/progress-db.ts (`exercise_results` never read; `runs` read back; replies keep `exercises: {}`). Old tabs' `attempt` and `import-exercise` entries are still accepted and written by 0015, and the backfill folds them into the lesson records.
- **Browser:** lib/progress-store.ts keeps answers in the account's local detail (`parlons-progress-v1:local:<userId>`), never queued, kept at sign-out, shown only to that account, merged into every read. Runs go out as `run` entries with `addRuns` (lib/progress-outbox.ts). Old `attempt` and `import-exercise` entries, and an old cache's answers, move into the local detail and are never sent. Imports send lessons (with `runs`) and writing tasks; signed-out answers merge into the local detail. Local records count their runs (lib/progress-core.ts).
- **Checks:** scripts/check-progress-db.ts, e2e/progress.spec.ts and reading.spec.ts (one record with `runs` 1, then 2; no `exercise_results` rows; answers kept after a reload), e2e/production-smoke.spec.ts step 4, e2e/subscription-preview.spec.ts (lesson rows kept).

### 8.2 Your steps, in order

1. **Before deploying**, in the Supabase SQL editor: paste all of supabase/migrations/0015_progress_runs.sql and Run; it should say "Success". Then paste all of supabase/tests/rls.sql and Run; it should end with "PASS: ALL RLS CHECKS PASSED".
2. From PowerShell in the project folder: `npm run test:progress-e2e` (it needs 0015), then `npm run build`.
3. **Deploy** the step 1 code to Vercel.
4. **Counts before:** paste all of supabase/backfill/progress-v2-counts.sql and Run. Keep the 9 values.
5. **Backfill:** paste all of supabase/backfill/progress-v2-backfill.sql and Run; it says "Success. No rows returned".
6. **Counts after:** run progress-v2-counts.sql again. Rows 3, 4, 8 and 9 must be 0; rows 5 and 6 up by row 3's "before" value; row 7 up by row 9's "before" value.
7. `npm run test:prod-smoke` against the live site.
8. Wait 14 days, then run the counts (and the backfill, then the counts) once more, and ask for step 2.

### 8.3 The CSV copy before step 2 deletes the rows (skipped: answer 11)

Supabase's table view exports only the rows on screen, so use the SQL editor:

1. Open **SQL Editor**, **New query**, and run: `select * from public.exercise_results order by user_id, exercise_id;`
2. Check the row count under the result against `select count(*) from public.exercise_results;` run in a second query. If they match, click **Export**, then **Download CSV**.
3. If the editor caps the rows shown, run the select once per range instead, adding `limit 50000 offset 0`, then `offset 50000`, and so on, and download each part.
4. Keep the file(s) somewhere private: they hold learners' answers by user id.

## 9. Step 2 as built (Prompt 92)

### 9.1 What changed

- **SQL:**
  - supabase/migrations/0016_progress_no_answers.sql: `apply_progress()` acknowledges `attempt` and `import-exercise` entries as applied, without checking them, and writes nothing for them. The 6,000-row exercise cap is gone; runs, lesson imports and writing tasks are unchanged from 0015. Undo: supabase/rollback/0016_progress_no_answers.sql (the 0015 function; deleted rows stay deleted).
  - supabase/backfill/progress-v2-delete.sql (generated by scripts/build-progress-backfill.mjs with the other two files), one transaction: it refuses unless 0016 is in place, runs the backfill once more, refuses and deletes nothing unless count rows 3, 4 and 9 are all 0 (the same expressions as progress-v2-counts.sql), then deletes every row of `exercise_results`. It ends with one row, `exercise_results_rows` = 0. Running it again is harmless.
  - `exercise_results` itself, its policies and its grants are unchanged: the empty table stays (answer 8).
- **Server:** lib/progress-validate.ts lists old tabs' per-question entries as `ignored` (their payload shape is still checked, so an unknown field still refuses the call); lib/progress-sync.ts answers them as applied and never sends them to the database; `SyncItem` has only `run`, `import-lesson` and `writing`. lib/progress-db.ts: reset deletes `lesson_progress` and `writing_task_progress` only. Nothing on the server reads or writes `exercise_results`.
- **Features:** Daily review's practised lessons, /progress, /practice, /reading and the import already use the lesson records plus the browser's own detail since step 1; the server's replies carry no per-question data, so nothing else changed.
- **validate:content:** the exercise cap and its 80% warning are gone. New limits: lesson records (lessons and reading texts) at most 600 with a warning at 80%, writing tasks at most 200, and at most 1,000 graded exercises per lesson (a run's total). At most one writing task per lesson was already checked by lib/lessons.ts.
- **Tests:** rls.sql (old entries acknowledged and write nothing, no exercise cap, apply_progress never names `exercise_results`; 431 checks), test:sql (0016 twice; the deletion refused before 0016; the guard stops on a missed record and deletes nothing; the deletion folds in a late answer, empties the table and reports 0; twice changes nothing; the counts after it; 0016's rollback writes answers again), test:progress (validate, sync and store tests), test:reading, scripts/check-progress-db.ts (needs 0016: old answers acknowledged by the server and by `apply_progress` itself, no rows written), e2e progress, reading and review specs (no clean-up of `exercise_results`), and the prod smoke test (step 4: no `exercise_results` rows at all for the test account).
- **Not done here:** the slimmer content index (section 1). lib/generated/progress-index.json keeps its exercise ids for now, because progress-v2-delete.sql runs the backfill, which needs them. Slim it, and remove the three backfill files, when the table is dropped.

### 9.2 Your steps, in order

Run the SQL **before** deploying. 0016 and the deletion both work with the step 1 code that is live now (it sends no per-question entries, and only an old tab's would reach `apply_progress`, which 0016 then acknowledges). The production smoke test after the deploy expects no `exercise_results` rows, so the deletion must come first.

1. In the Supabase SQL editor: paste all of supabase/migrations/0016_progress_no_answers.sql and Run. It should say "Success".
2. Paste all of supabase/tests/rls.sql and Run. It should end with "PASS: ALL RLS CHECKS PASSED".
3. Paste all of supabase/backfill/progress-v2-delete.sql and Run. It should return one row, `exercise_results_rows` = 0. If it stops with "count rows 3, 4 and 9 must all be 0", nothing was deleted: send me the message.
4. Optional: paste all of supabase/backfill/progress-v2-counts.sql and Run. Rows 1 to 4 and 9 are 0, row 8 is 0, rows 5 to 7 are as after the backfill (35, 2, 31) unless learners have practised since.
5. Optional, from PowerShell in the project folder: `npm run check:progress-db` (it needs PROGRESS_TEST_EMAIL and PROGRESS_TEST_PASSWORD set, as before).
6. **Deploy** the step 2 code to Vercel.
7. `npm run test:prod-smoke` against the live site.
8. Optional, to return the deleted rows' space to the database at once (otherwise the table reuses it): in a new SQL editor query, run `vacuum full public.exercise_results;` on its own.
