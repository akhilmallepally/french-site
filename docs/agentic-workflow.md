# Agentic workflow for Parlons (French Properly)

Written 13 December 2026, after Prompt 132 and the preview-trim prompt that followed it. This document describes how the project is built by agents and by the owner: who does what, how one prompt runs from start to finish, which checks gate which change, and what to change next. CLAUDE.md still holds every writing and working rule. This file only arranges them into a process.

## 1. The project today

| Area | State |
|---|---|
| Lessons | 326 MDX lessons: A1 49, A2 56, B1 59, B2 59, C1 57, C2 46. A1 and A2 are free, plus one sample lesson at each of B1, B2, C1 and C2. |
| Reading | 110 original texts (20 each from A1 to B2, 15 each at C1 and C2), 660 questions. |
| Features | Google sign-in (Supabase), gating with previews and paywall markup, progress sync and daily review (both behind `NEXT_PUBLIC_*` flags), placement test, conjugation trainer, /tenses, listen buttons, SEO and structured data. |
| Payments | Dodo. A founding lifetime offer ($8) ends on **31 December 2026 at 16:59 UTC** or when the spots run out. After that only the yearly subscription is sold. The go-live checklist is docs/plans/subscription.md section 11. |
| Database | 18 migrations in supabase/migrations, each with a rollback. The owner runs SQL. Claude Code never does. |
| Checks | About 45 npm scripts: content validators, heuristics (check:words, check:structures), level wrap-ups, unit tests, HTTP tests on a fresh server, SQL tests on PGlite, Playwright e2e and the production smoke test. |
| Human review | Not started: B2 253 items, C1 309, C2 291, plus docs/review-needed.md (about 2,900 lines) and the B1 review. |
| History | 132 numbered prompts in docs/progress-log.md and 158 commits, all made by the owner. |

## 2. How work flows now

The loop has run without change since Prompt 1:

1. The **planner** (the owner with a chat assistant) writes a numbered prompt.
2. **Claude Code** (one session per prompt) reads CLAUDE.md, does the work, runs the check set that the prompt names, logs it in docs/progress-log.md and reports in about 8 lines.
3. The **owner** reviews the diff and the generated reports, runs any SQL or dashboard steps, commits and pushes. Vercel deploys from master.

**What works.** The numbered prompts and the log give a full audit trail. Rules that kept being broken became scripts (check:words, check:structures, the audits, test:gating). Plans are approved before big work starts. Nothing reaches production without a human commit.

**What's weak.**
- **Stale state.** docs/project-state.md is dated 14 November. It still calls the site free, says C2 is only planned, and has nothing on reading, subscriptions, previews or SEO. A new session that reads it starts out wrong.
- **One large instruction file.** CLAUDE.md is about 6,900 words, and every session loads all of it: B1, B2, C1, C2 and reading rules, even for a payments fix. That uses context, and level rules can leak into the wrong level.
- **Check sets are typed out by hand.** The full set is 17 commands with ordering traps: HTTP tests need a fresh server, and test:no-supabase-env leaves a no-config build in .next. Each prompt reruns them by hand and reports by hand.
- **Unclear deploy state.** The repo doesn't say whether the progress and review flags are on in Production, or whether the live subscription checklist has been done.
- **The bottleneck is human review.** About 850 itemized claims wait for a native speaker, and new content adds to the list faster than it shrinks.
- **The log format has drifted.** The latest entry has no prompt number.

## 3. Roles

| Role | Who | Does | Never does |
|---|---|---|---|
| Owner | You | Decides prices, dates, policies and customer-facing wording. Approves plans. Runs SQL and the Supabase, Vercel and Dodo steps. Commits, pushes, turns on flags. | Merges unchecked work. |
| Planner | You with a chat assistant | Writes each prompt, names its check set, reviews the outputs (docs/all-data.md, docs/audit-report.md, live pages) and decides what to fix. | Edits files directly. |
| Executor | Claude Code, one session per prompt | Reads, edits, runs scripts, writes plans, logs and reports. | Commits, runs SQL on production, uses a live Dodo key, spawns a self-review subagent, decides wording or prices. |
| Gates | The scripts | Mechanical checks, which are the only automated "reviewer". | Judgement calls (meaning, register, naturalness). |
| Native reviewers | Recruited humans | Confirm grammar, usage and facts from the reviewer briefs. | - |

Verification comes from scripts plus human review, not from a second agent marking the first agent's work. That matches the no-self-review rule.

## 4. Prompt types

Every prompt is one of these types. The type decides the gates.

| Type | Output | Gate before the next step |
|---|---|---|
| **Plan** | A plan file (docs/plans/…, or docs/<level>-<unit>-plan.md). No code or content. | Owner approval. |
| **Build step** | Code or content for one approved step (one unit, one feature step). | The named check set passes, and the owner reviews. |
| **Audit** (read-only) | A findings file (for example docs/translation-audit/B2.md). No other changes. | The owner picks which findings to fix. |
| **Fix** | Changes limited to the chosen findings. | The check set passes. |
| **Owner steps** | Numbered clicks or one SQL block, after check:sql and test:sql pass. | The owner runs them, then a verification run (check:progress-db, check:review-db, check:live-subscription, test:prod-smoke). |
| **Wrap-up** | Level wrap-up script output, reviewer briefs, an updated project-state.md. | The owner reads the judgement calls. |

## 5. One prompt, start to finish

1. **Intake.** Read CLAUDE.md, docs/project-state.md, the plan named in the prompt and the last two log entries. For content, also read the level's conventions, the syllabus and the coverage map (c1-find or c2-find before any "you know X from Y").
2. **Stop for decisions.** If the prompt leaves a price, date, policy or customer-facing wording open, ask before going on. If a new unit or feature has no approved plan, write the plan and stop.
3. **Do the work** for this prompt's scope only. Note anything else you find for a later prompt.
4. **Verify** with the check set from section 6. HTTP tests run on a fresh server, after stopping any orphaned `next start`. Report failures as failures, with the output, even when they're outside the prompt's scope.
5. **Record:**
   - docs/progress-log.md: `## Prompt N: title`, listing the files changed, the decisions, the check results and anything not done;
   - the level writing log, docs/review-needed.md and docs/syllabus.md when the content or scope changed;
   - docs/project-state.md when a status, flag, count or next step changed.
6. **Report** in about 8 lines: what changed, what was checked, what is waiting for the owner.
7. **Owner:** review the diff, commit, push, then do any owner steps and the verification run after deploy.

## 6. Which checks gate which change

| Change touches | Run |
|---|---|
| A lesson (any level) | Content checks (validate:content, test:content, test:reading, tsc, build), test:checker, audit:content. |
| A B2 to C2 lesson | The above, plus check:words, check:structures and test:b2-exercises; for C1, check:c1-links and b2-links-ids; for C2, check:c2-links and wrapup:c2 (and check:alexandrines for verse). |
| A reading text | Content checks, then build:reading-ids and test:gating (the leak scan). |
| Vocab or card text | The above, plus build:review-cards and test:review. |
| Gating, previews, paywall or the header | test:gating, test:no-supabase-env (then rebuild), test:safe-next and build. |
| Progress or review code | test:progress, test:review, test:progress-e2e (then build). |
| Payments, pricing, entitlement | test:checkout, test:webhook, test:gating, check:sql, test:sql. |
| SQL | check:sql and test:sql before the owner sees it. A rollback file for every migration. |
| Anything shared, or unsure | The full check set from CLAUDE.md. |
| After a production deploy that touches flags or payments | test:prod-smoke (owner-triggered). |

## 7. Where parallel work is safe

Content has a strict course order: check:words and check:structures judge each lesson against everything before it. So:

- **Keep serial:** lesson writing, any change to shared counts (lib/reading.ts, scripts/validate-content.ts, the tests that hold totals), migrations and anything to do with payments.
- **Safe to run in parallel** (separate sessions, read-only, each writing its own findings file): translation audits per level, overlap and repeat checks, SEO audits, preview-length reports. Their fixes are then applied serially.
- **Worktrees** don't fit well while the owner makes every commit, because worktree changes have to be committed before they can be merged. Use them only if you start committing per stream.

## 8. Recommended changes, in priority order

1. **Confirm the subscription launch now.** The founding offer ends on 31 December. Check items 1 to 7 of docs/plans/subscription.md section 11 (the live product, the Dodo settings, the webhook, check:live-subscription, 0012, the Vercel variable, the redeploy). Until they're done, nobody can buy anything after the switch.
2. **Make project-state.md the live state.** Rewrite it once (levels, reading, features, flags in Production, payments, open items). Then make updating it step 5 of every prompt that changes status. It's the first file each new session reads.
3. **One command per check set.** Add a small runner (scripts/run-checks.mjs, no new dependencies) with `npm run checks:content` and `npm run checks:full`. It would stop orphaned servers, run the commands in the right order, rebuild after test:no-supabase-env and print one pass/fail table to paste into the log. Prompts then name a set instead of listing commands.
4. **Load level rules only when needed.** Keep the working rules, stack and general lesson rules in CLAUDE.md. Move the B1, B2, C1, C2 and reading conventions into on-demand project skills (.claude/skills/write-b2-lesson/SKILL.md and so on) or into docs/conventions/<level>.md files that a prompt names. This cuts most of the always-loaded text from code-only prompts.
5. **Make native review the critical path for content.** Recruit the reviewer for C1 first (as already planned). Collect answers in one structured file per unit, keyed by lesson id. Run "apply review" prompts unit by unit. Hold new paid content until the backlog starts shrinking.
6. **Clear the small open items:** the `l'` gender notes (189 cards, docs/review-content-todo.md), the B2 browser test, and phone and learner tests.
7. **Fewer permission prompts.** There's no .claude/settings.json yet. An allowlist for the read-only npm scripts and git read commands would cut interruptions without loosening the commit and SQL rules.
8. **Keep the log format fixed:** `## Prompt N: title` on every entry.

## 9. Prompt template

```
Prompt N: <title>
Type: plan | build step | audit | fix | owner steps | wrap-up
Follow CLAUDE.md. Plan: <path or none>.
Scope: <what changes>. Out of scope: <what doesn't>.
Decisions already made: <prices, wording, dates, if any>.
Check set: content | full | <the named commands from section 6>.
Update: progress log, <writing log>, <review-needed>, <syllabus>, <project-state>.
Owner steps expected: <none | SQL | Vercel | Dodo | Supabase>.
```
