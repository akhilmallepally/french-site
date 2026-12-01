# Progress v2: one record per lesson and per reading text (plan, Prompt 90)

Status: plan only. No code or migration is written yet.

## Decisions (owner, Prompt 90, final)

1. The server stores one record per lesson and per reading text: best score (score/total), completed (passed) with its date, last attempt time and the attempt count. No per-question records on the server.
2. A record is saved whenever the learner finishes a lesson's or text's exercises, at any score. "Completed" is set once they pass.
3. Per-question details stay in the learner's browser only.
4. The existing per-question rows in `exercise_results` fill the per-lesson records first (best-of). Then they're deleted to free the space.

## 1. Audit: per-question data today, and what each part uses instead

"Per-question data" means `ProgressData.exercises` in the browser (attempts, correct count, last result, time per exercise id) and `exercise_results` on the server. C2 writing tasks (`writing_task_progress`) are per exercise too; see section 2.4.

### Server

| Where | What it does with per-question data today | v2 |
|---|---|---|
| `exercise_results` (0002, 0006) | One row per user per exercise, 6,000 cap | Backfilled into `lesson_progress`, then dropped (step 2) |
| `apply_progress()` (0006) | `attempt` and `import-exercise` entries write `exercise_results` | Step 1: still accepted and written, for old outboxes. Step 2: acknowledged as applied, nothing written |
| RLS and grants (0003, 0006) | select and delete own rows on `exercise_results` | Go with the table |
| lib/progress-validate.ts | Checks `attempt` and `import-exercise` entries against the index's exercise ids | Keeps accepting both kinds (old outboxes). New: `run` takes an optional `addRuns`, `import-lesson` an optional `runs` |
| lib/progress-sync.ts | `Rows.exercises`, the read-back of touched exercise rows, `exercises` in the reply | Reply keeps `exercises: {}` (an old tab's parser expects the key) and stops reading the table |
| lib/progress-db.ts | Reads `exercise_results` (some and all), deletes them on reset | Reads `lesson_progress` only. Reset deletes lesson rows (and writing rows until step 2) |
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

`lesson_progress` already holds most of decision 1. Step 1 adds one column and two for writing tasks:

| Column | Type | Rule |
|---|---|---|
| user_id, lesson_id | uuid, text (1 to 120) | Primary key, unchanged |
| best_score, best_total | int | 1 ≤ total ≤ 1,000, 0 ≤ score ≤ total, unchanged |
| status, completed_at | text, timestamptz | "completed" once a run passes (80%), dated by the first passing run, unchanged |
| last_run_at | timestamptz | The last attempt time: the latest finished run (for a backfilled answers-only row, the latest answer) |
| **runs** | int, 0 to 100,000, default 0 | **New.** Finished runs (the attempt count) |
| **writing_done_at** | timestamptz, null | **New.** C2 only, see 2.4 |
| **writing_checked** | smallint[], at most 10 items, each 0 to 9 | **New.** C2 only |
| updated_at | timestamptz | Unchanged |

Merge rules in `apply_progress` (and the same in lib/progress-merge.ts for the cache):

- **Best:** a strictly higher ratio replaces the best (cross-multiplied); a tie keeps the stored one. Unchanged.
- **Completed:** the earliest completion wins; it's never removed. Unchanged.
- **Last attempt:** the later time wins. Unchanged.
- **Runs:** a `run` entry adds its `addRuns` (1 by default, so an old tab's entry counts once) only when its `runAt` is later than the stored `last_run_at`. A resent entry has the same time, so it's counted once. An `import-lesson` entry takes the larger of the two counts. This is the rule `exercise_results.attempts` uses today. Its known limit: a run made offline on one device and sent after a later run from another device still improves the best score and completion, but isn't counted. The count is approximate; the score, completion and dates are exact.
- Two runs before a flush share one pending entry: `addRuns` adds up, and the newer score and time are used, with the best kept.

Limits per learner: 600 lesson rows (unchanged; the content uses 356, that's 326 lessons and 30 reading texts, 59%); runs up to 100,000 per row; 200 entries and 128 KiB per call, as now. The 6,000 exercise cap goes with the table.

### 2.2 Reading

Reading texts already use `lesson_progress`, keyed by their permanent ids (`reading-<level>-<words>`), and the index marks them `kind: "reading"`. They keep exactly that. Their questions (180 today) leave `exercise_results` like any other exercise. Nothing else changes for reading.

### 2.3 The backfill (decision 4)

For each learner and each lesson or text with rows in `exercise_results`:

- **Candidate score:** the lesson's graded exercises (from the content index, current content) whose last result is accepted (`correct` or `correct-accents`), out of the lesson's graded exercise count. Rows for exercise ids no longer in the content are ignored.
- **Candidate time:** the latest `last_attempt_at` of those rows.
- **Merge, best-of,** with the same rules as 2.1:
  - no record yet: create one with the candidate score, `last_run_at` = candidate time, `runs` = 0, completed (dated by the candidate time) if it passes;
  - a record already exists: the candidate replaces the best only if its ratio is strictly higher; completion only moves earlier; `last_run_at` and `runs` stay as they are.
- Existing rows get `runs = 1` in 0015: each one came from at least one finished run. Earlier counts weren't kept (`lesson_scores` was dropped in 0006, empty).
- The graded counts come from a generated SQL values list (scripts/build-progress-backfill.ts, from the index), checked by check:sql and test:sql like every SQL file.
- It's idempotent: running it twice changes nothing the second time. Step 2 runs it once more, inside the same transaction as the drop, so rows written after the first run are folded in too.

### 2.4 C2 writing tasks

`writing_task_progress` is also a per-exercise table (25 tasks, at most one per lesson). The plan folds it into the lesson record (`writing_done_at`, `writing_checked`), with the same merge rules as now (the later "done" wins, ticks as sent). In step 1 `apply_progress` writes both places, so the server code deployed at that moment keeps seeing them. Step 2 drops the old table. Text is never stored, as now. (Open question 3.)

## 3. The safe order

At every point a learner's progress is in at least one place the running code reads.

1. **0015 (additive), run by you, before the deploy.** It adds `runs` (existing rows get 1) and the two writing columns, copies `writing_task_progress` into them, and replaces `apply_progress` with a version that accepts every current entry kind plus `addRuns` and `runs`. `attempt` and `import-exercise` are still written to `exercise_results`; writing entries go to both places. The old deployed code works unchanged against it: same function name and input, same tables.
2. **Deploy step 1 code.** New tabs send only `run`, `import-lesson` and `writing`. Answers stay in the browser. The server stops reading `exercise_results`; its reply keeps an empty `exercises`.
   - Old tabs: after a deploy their server-action ids may no longer exist, and they then pause sync until the next page load (lib/progress-store.ts, "server action not found"). Their outbox stays in localStorage. On that next load the new code reads it: `run` entries are sent (counted once), and `attempt` and `import-exercise` entries go into local detail and leave the outbox. If an old tab can still reach the server, its per-question entries are written to `exercise_results` as before, and the backfill picks them up.
3. **Backfill, run by you** (supabase/backfill/progress-v2-backfill.sql). It ends with the count report (section 3.1). Re-running is harmless.
4. **Wait** (I suggest 14 days; open question 5), then check the counts again.
5. **0016, run by you after checking the counts.** In one transaction: `apply_progress` stops writing per-question data (those entries are acknowledged as applied); the backfill runs again; a guard stops the whole file if any check in 3.1 fails; then `exercise_results` and `writing_task_progress` are dropped. Dropping frees the disk at once; deleting rows would only mark the space reusable until a full vacuum. That's why the plan drops them (open question 4).

### 3.1 Count report (part of the backfill and of 0016's guard)

- learners with `exercise_results` rows; (learner, lesson) pairs in it whose lesson is in the content;
- of those pairs, how many have no `lesson_progress` row (**must be 0**);
- how many have a stored ratio below the candidate ratio (**must be 0**);
- `lesson_progress` rows before and after, and how many were created by the backfill;
- `writing_task_progress` rows without matching lesson columns (**must be 0**).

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
| Heavy learner (everything: 4,800 questions incl. 180 reading, 356 lessons and texts, 25 writing tasks) | 1.30 MB + 89 KB + 8 KB ≈ **1.39 MB** | 356 × 260 + 25 × 40 ≈ **94 KB** |
| 1,000 typical learners | **70 MB** | **5 MB** |
| 1,000 heavy learners | **1.39 GB** (2.8 times the free plan's 500 MB) | **94 MB** |

- After v2, review cards are the larger table: about 69 KB for a typical learner and 1.1 MB for one with every card (docs/plans/review.md). They aren't part of this plan.
- New per-learner limits: 600 lesson rows, 100,000 runs per row, 10 ticks per writing task; no exercise cap.
- Measure with the SQL in docs/plans/progress.md §13.4 before step 1 and after step 2.

## 6. Tests

- **Backfill (test:sql, PGlite):** answers only → new record with the right score, total, time and `runs` 0; record plus better answers → best replaced, completion moved earlier only; record plus worse answers → unchanged; exercises no longer in the content → ignored; a reading text's questions → its record; running twice → no change; the count report on a fixture with known numbers; 0016's guard stops on a missing row and drops nothing.
- **Old entries from old tabs:** after 0015, `attempt` and `import-exercise` are written as today; after 0016 they're acknowledged as applied and nothing is written; a `run` without `addRuns` counts once; a resent run counts once; an older run from another device improves the best but not the count.
- **Sync (test:progress):** a full run sends one `run` entry and no `attempt`; answers land in the local detail only; two runs before a flush send `addRuns: 2`; a snapshot never removes local detail; an old outbox with `attempt` entries is moved to local detail and never sent; the reply's empty `exercises` is accepted by the old parser (a fixture of the current client code).
- **Import (test:progress):** signed-out lesson records are sent with `runs`; signed-out answers are merged into the account's local detail and not sent; the claim and the marker as today; local detail is kept at sign-out and never shown to another account.
- **Summary and review:** "Started, not finished" and `practisedLessons` read local detail plus records; on a fresh browser only records count.
- **e2e (test:progress-e2e):** progress.spec and reading.spec expect a `lesson_progress` row with `runs` 1, then 2 after a second run, and no `exercise_results` rows from the new code; per-question state survives a reload on the same browser.
- **prod smoke and subscription preview:** step 4 checks the lesson row and `runs`; "progress kept after access ends" counts lesson rows.
- **RLS (supabase/tests/rls.sql):** policies on the new columns are the table's own; after 0016 the dropped tables are gone from the checks.
- Full checks after each step.

## 7. Rollout

Two prompts, with your SQL runs between them:

1. **Prompt A (step 1):** 0015 and its rollback, the backfill SQL with the count report, the new client and server code, the tests above, and docs. You then: run 0015 → deploy → run the backfill and read its counts → wait.
2. **Prompt B (step 2):** 0016 (function swap, final backfill, guard, drop), the slimmer index, removal of the old-entry code paths that write per-question data, test and doc updates (db-setup, the progress plan's size section, project-state). You run 0016 after checking the counts, then deploy.

### Open questions

1. Backfill score: count exercises whose **last** answer was accepted (recommended; it matches what a run scores now), or those **ever** answered correctly?
2. May the backfill mark a lesson completed when the answers alone reach 80% (dated by the latest answer)? Recommended: yes.
3. Writing tasks: fold into the lesson record (recommended), or keep `writing_task_progress` (25 rows per learner at most)?
4. Drop the two tables (frees the space now, recommended), or delete their rows? And do you want a CSV export of `exercise_results` first?
5. How long to wait between the deploy and 0016? Recommended: 14 days.
6. Is it acceptable that an unfinished lesson shows as "started", and adds review cards, only on the device where it was practised? (It follows from decisions 2 and 3.)
