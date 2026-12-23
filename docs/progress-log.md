# Progress log

## Progress plan (Prompt 52)

- **The db branch is already on master.** It was merged as PR #2 (68e2d9f). `master..origin/db` is empty and merge-tree returns master's own tree, so there's nothing to merge and no conflicts. It added profiles, lesson_progress, exercise_results, lesson_scores and saved_vocab, with RLS forced and own-row policies, touch_last_active(), the RLS test and rollback, and a proxy that only refreshes the session cookie and fails open. No app code uses the tables yet, and nothing handles offline progress.
- **Tables (new migration 0006).** Keep lesson_progress and exercise_results. Add writing_task_progress (done, ticked indices, done_at, no text column) and exercise_results.last_attempt_at. Drop the (user_id, lesson_id) index and lesson_scores (it's run history). Writes go only through apply_progress(), which is security definer, takes the user from auth.uid(), checks id formats and caps rows per user.
- **Budget.** About 270 B per exercise row and 250 B per lesson row. A user with 20 lessons uses about 70 KB, and one who has finished A1 to C2 about 1.35 MB. 400 MB holds about 5,700 users of the first kind or 290 of the second.
- **Store.** A facade keeps the `progressStore` export: the local store when signed out (or with sync off), SupabaseProgressStore when signed in. Writes go to a per-user cache and outbox in localStorage first, then flush through syncProgressAction with retry and backoff. Failed calls keep every entry and only rejected ids are dropped, so no answer is lost. Reads come from the cache and refresh from getProgressAction once per page load.
- **Actions.** getProgressAction, syncProgressAction (batches of up to 200, ids checked against the content index) and resetProgressAction. Retries are idempotent through last_attempt_at and best-of merges.
- **Import.** Runs on the first sign-in on a device, and again only if there's newer anonymous data, controlled by a per-user marker. Rules: best score by ratio, earliest completion, latest run, the max of attempt counts, and the later writing task. Anonymous data is kept, and the dashboard shows a one-time notice.
- **Dashboard** at /progress: continue where you left off, progress per level and unit, lessons started but not finished, and review lessons to revisit. Signed-out visitors see this browser's progress and a prompt to sign in.
- **Rollout.** 0006 migration, then the content index and merge rules, the server actions, the store (behind NEXT_PUBLIC_PROGRESS_SYNC), the import, the dashboard and a wrap-up, with a commit after each. Rollback is the env flag or rollback/0006.
- **Open questions.** Which migrations have run in Supabase; dropping lesson_scores; locking direct writes; what the dashboard shows first; "last practised" against "last opened"; anonymous progress after sign-out; the import notice.
- **Checks:** validate:content, test:content, test:checker (36/36) and build all pass. Only docs changed.

## Progress step 1: migration 0006 (Prompt 54)

- **Step 0 results were not filled in** (the prompt still had blanks), so 0006 checks its own preconditions. It stops, changing nothing, if 0001 to 0003 are missing or if lesson_scores has rows.
- **Plan changes** (docs/plans/progress.md): the open questions are now Decisions. Other changes:
  - Import owner: the first account to sign in on a browser gets its signed-out progress, and later signed-out work goes only to that account (key parlons-progress-import-owner-v1).
  - Runs accept a known lesson id with 1 ≤ total ≤ 1,000.
  - No clamping of times; an entry more than 24 hours ahead is rejected.
  - At most two outbox entries per key, one in flight (frozen) and one pending, sent in order.
  - One Web Lock, parlons-progress-outbox, around every read-modify-write.
  - "Failed to find Server Action" and malformed replies keep everything and pause retries until the next page load.
  - apply_progress execute is granted to authenticated only.
- **Writing-task finding:** writing-task.tsx can't un-mark a task, so `check (done)` stays. Changing the ticks saves only on "Mark as done" again, as a new record with a later done_at that replaces the old one.
- **0006**, in one transaction and safe to re-run:
  - adds writing_task_progress (no text column; RLS forced; read and delete policies) and exercise_results.last_attempt_at (backfilled from updated_at);
  - drops the (user_id, lesson_id) index, and lesson_scores if it's empty;
  - revokes direct insert and update on the three progress tables;
  - adds apply_progress(): security definer, empty search_path, user only from auth.uid(), entries applied in order, id/result/score/24-hour checks, caps of 6,000/600/200 on new rows, and idempotent merges. It returns applied keys and rejected codes.
  - Also written: rollback/0006 and an updated rollback_all (which still warns that it deletes purchases).
- **rls.sql** is reworked for 0006: it adds a third user at the caps and keeps rollback at the end.
- **db-setup.md:** the step 0 queries, the run order, the orphan-ids and size queries, and the manual checklist.
- **SQL not run:** there's no psql or Supabase CLI here, and the Docker engine isn't running (nothing installed or started). I only checked the SQL by reading it and counting its blocks.
- **Owner's steps in Supabase (SQL Editor):**
  1. Run the step 0 queries in db-setup.md and send me the results.
  2. Run 0006 and check that it says Success.
  3. Run supabase/tests/rls.sql and expect "PASS: ALL RLS CHECKS PASSED", with no FAIL error.
  4. In Advisors → Security Advisor, click Refresh. apply_progress may appear as a security definer function exposed through the API; that's intended.
  If 0006 or the test fails, send me the error text.
- **Checks:** validate:content, test:content, test:checker (36/36) and build all pass, as before. No app code changed.

## Payment webhook fix (Prompt 54b)

- **Resend result was not reported** (the prompt still had the placeholder), so it isn't known yet whether the hand-granted resend gave 200 and a row.
- **Cause:** 0003 and 0005 revoke privileges from public, anon and authenticated only, and never grant anything to service_role. So service_role had only what this project's default privileges give it, which was nothing on purchases (42501 on the first select, so all 8 deliveries returned 500).
- **0007_service_role_grants.sql** (one transaction, safe to re-run, with rollback; rollback_all updated):
  - adds unmatched_payment_events (no PII; one row per provider, order and reason; RLS forced, no policy) and find_user_id_by_email() (security definer, empty search_path, case-insensitive, null unless exactly one match);
  - revokes everything from service_role in public, then grants exactly select, insert and update on purchases, select and insert on unmatched_payment_events, and execute on find_user_id_by_email();
  - rls.sql checks the exact privilege matrix for service_role, authenticated and anon, and runs service_role's allowed and refused operations.
- **Handler** (lib/payments/webhook.ts, route.ts, parsers):
  - Idempotent on the payment id.
  - Matches by the metadata user id (signature checked), then by email without regard to case.
  - No match or unstorable data: recorded in unmatched_payment_events with the webhook-id, and 200 is returned.
  - Returns 500 only for retryable errors (anything except Postgres 22xxx/23xxx).
- **refund.succeeded:** sets the purchase to refunded, which ends access; any refund, partial or full. A refund that arrives first blocks the later grant.
- **dispute.opened:** sets the purchase to disputed, which suspends access unless it's already refunded. Nothing restores access if the dispute is won.
- **Tests:** a resent payment, concurrent deliveries, an unmatched user, an email in another case, a bad and a stale signature at the route, retryable and final errors, refund before payment, and disputes. test:webhook passes 70/70.
- **Docs:** docs/payments-recovery.md (resend in Dodo, check the row and the access, grant by hand); db-setup.md updated.
- **You run in Supabase (SQL Editor):**
  1. Run 0007; it keeps the hand-made grant and makes it reproducible.
  2. Run supabase/tests/rls.sql (needs 0001 to 0007) and expect "PASS: ALL RLS CHECKS PASSED".
  3. Run the Security Advisor.
  4. Run the first query in payments-recovery.md.
  Then deploy the handler. None of the SQL was run here.
- **Checks:** validate:content, test:content, test:checker (36/36), test:webhook (70/70), test:safe-next (7/7) and build all pass.

## 0007 check (Prompt 54c)

- **Service-role client:** only lib/payments/webhook.ts creates one. It touches purchases (select, insert, update), unmatched_payment_events (insert, select) and find_user_id_by_email(), and 0007 grants exactly those, so 0007 is unchanged. Checkout, pricing, the founder-spots count and the access check all use the publishable-key session client (anon or authenticated), which 0007 doesn't touch.
- **find_user_id_by_email():** 0007 revokes execute from public, anon and authenticated and grants it to service_role only. rls.sql already checked anon, authenticated and service_role; it now also checks PUBLIC explicitly and that only the owner and service_role hold execute.
- **payments-recovery.md:** a no-refund policy line (A1 and A2 are free; refunds only for /refund's exceptions, such as a duplicate charge) and step 5, restoring access by hand after a dispute is won.
- **Found, not fixed:** hasActiveEntitlement (lib/purchases.ts) uses maybeSingle(), so a user with two active purchases (a duplicate charge) gets an error and is shown as unpaid until one is refunded.
- **Checks:** test:webhook 70/70 and build pass.

## rls.sql service_role check (Prompt 54d)

- **The function list was not pasted** (the prompt still had the placeholder), so no function was decided by name and nothing was revoked; 0007 is unchanged.
- **Why the check failed:** all six of our functions revoke PUBLIC, and 0007 revokes service_role's direct grants. The functions it hit therefore come from outside our migrations and run through PUBLIC (the default ACL) or role membership, which a revoke from service_role can't remove. The only function the service-role client calls is find_user_id_by_email(); get_founder_spots_left() is called with the session client.
- **rls.sql now checks against an explicit list:** find_user_id_by_email(text) is allowed. Trigger and event-trigger functions (not callable directly) and extension functions are kept and listed in a NOTE. Anything else fails, naming the function and its source (PUBLIC, a direct grant or membership). The standalone query is in db-setup.md, section 2.
- **Re-run 0007? No.** Re-run only the updated rls.sql. If it still fails, send me the functions it names and I'll decide each one (a PUBLIC grant also exposes them to anon and authenticated).
- **Checks:** test:webhook 70/70 and build pass.

## rls.sql baseline (Prompt 54e)

- Before seeding, rls.sql now records the real founder spots left and the 'lessons' pricing row in rls_test.baseline (rolled back with everything else). The founder-spots checks expect baseline − 2 after the two seeded purchases and baseline − 1 after user A is deleted, floored at 0.
- Checks that assumed fixed values now use the baseline: the pricing reads (as before the test, 1 row if active), the seeded purchase amounts (the real founder price, so each takes a spot) and the service_role purchase (founder price + 1, so it never counts). Refused inserts keep their literal amounts.
- No migration and no app code changed. Re-run only rls.sql.

## Home buttons (Prompt 55)

- **Home hero (app/page.tsx):** "Start learning →" now goes to /pricing. A new secondary button, "Try a free lesson", goes to /lessons/a1. It has a white card fill and a border, against the solid terracotta primary.
- **Home features:** only "Clear lessons" is a link (→ /lessons). The whole card is clickable, with an arrow, a hover border and an underlined, accented title on hover and keyboard focus. "Smart practice" and "Daily review" are unchanged and not clickable. All three links have a visible focus outline.
- **Other "Start learning" links (unchanged):** "Start learning B1" on /checkout/success (app/checkout/success/page.tsx) and in the payment-confirmed state of components/checkout-poller.tsx both go to /lessons/b1. The header and footer have none. Their links are Lessons and Pricing in the header, and Pricing, Terms, Privacy and Refund Policy in the footer.
- **Pricing page:** unchanged. "Start Free Lessons" still goes to /lessons/a1 with no sign-in, and all copy stays the same. A signed-in user with access already sees "You have lifetime access!" and a "Continue Learning" button (→ /lessons/b1) instead of the buy button. That card streams inside Suspense behind a neutral skeleton, so there's no flash of the wrong state.
- **Checks:** validate:content, test:content, test:checker (36/36), test:no-supabase-env, test:gating (all passed) and build pass. Next.js stopped some builds once with a security-upgrade reminder (SecurityFatalError), and the same build passed on a rerun.

## Next.js security upgrade (Prompt 56)

- **Advisory:** the build warning (Next.js's upgrade reminder) names no advisory. npm audit lists seven moderate ones for next ≤16.4.4, all first patched in 16.4.5:
  - GHSA-mfr8-8qww-v76h: 'use cache' via unstable_cache
  - GHSA-vc7v-qv4w-wrv8: nested 'use cache' with root params
  - GHSA-rhh4-g77r-r9qj: 'use cache' with binary arguments
  - GHSA-vvgp-ww4w-46vf: cacheComponents without Partial Prefetching
  - GHSA-7qx7-33qx-rqx2: SVG via the self-hosted image optimizer
  - GHSA-f3mh-rxg3-f5g2: cookies set with NextResponse on Edge routes
  - GHSA-pc58-hwjq-p385: route handlers forwarding fetched responses
- **Exposed? No:** there's no 'use cache', unstable_cache or root params, Partial Prefetching is on, next/image isn't used, and there are no Edge routes. The two route handlers return their own Response or redirect.
- **Upgrade:** next and eslint-config-next went from 16.4.3 to 16.4.5, exact versions. The lockfile changes only next, @next/env, @next/eslint-plugin-next, the @next/swc-* binaries and eslint-config-next. React stays at 19.3.0, and nothing else changed.
- **Release notes (16.4.4, 16.4.5):** a Turbopack PPR-resume bootstrap now gets the CSP nonce (no CSP here), a Turbopack chunking optimization was reverted, a dev-only CSS reload was fixed, internal JWT handling now uses fast-jwt, and 16.4.5 contains only the security fixes. Nothing touches proxy.ts, server actions, MDX or routing, so no code changed.
- **Checks:** all pass. validate:content, test:content, test:checker (36/36), test:safe-next (7/7), test:webhook (70/70), test:no-supabase-env (16 PASS), test:gating, and build twice, with no security reminder or SecurityFatalError either time.
- **npm audit:** 0 high and 0 critical. next is no longer listed, and 9 moderate items remain in dev or tooling packages (typescript-eslint and minimatch, @tailwindcss/typography's postcss-selector-parser), which I didn't change.

## Pricing discount display (Prompt 56b)

- **Prices (app/pricing/page.tsx, LifetimePlanCard only):** the founder price stays the largest (text-4xl). The standard price is struck through right after it, in `<s>`, at text-2xl in the muted grey (#6b7280 on white, 4.8:1, passes AA). A "Save N%" badge (accent on white, 4.9:1) follows, and the row wraps on mobile.
- **Values:** N is round((1 − founder ÷ standard) × 100), so 33 for $8 and $12. A new line, "Founder price for the first {founder_cap} learners, then {standard}.", uses founder_cap and standard_price_cents from pricing_settings. There's no spots-left count.
- **When it shows:** today the page treats the offer as live when get_founder_spots_left() is above 0 (`isFounder`). The new `showDiscount` also requires the founder price to be lower than the standard price, by at least 1%. Otherwise only one price shows, with no strikethrough, badge or founder line. The "Founding Offer" ribbon and the buy-button label still follow `isFounder`, unchanged.
- **Screen readers:** a visually hidden "Regular price $12, now $8." is read in place of the two visible numbers, which are aria-hidden.
- **Unchanged:** copy, buttons, the access state and the free card. The loading skeleton still shows the old small, hard-coded "$8 / $12" until the card streams in.
- **Checks:** validate:content, test:content, test:checker (36/36), test:gating and build all pass. The served /pricing shows "Save 33%" and the founder line with 100 and $12.

## Web Analytics (Prompt 56c)

- **Added:** @vercel/analytics 2.0.1 (exact, no dependencies), with `<Analytics />` from @vercel/analytics/next placed once at the end of `<body>` in app/layout.tsx. It records page views only, with no custom events. The component wraps itself in Suspense, and the build's route table is identical to the one before analytics (all 355 pages, same ○/◐/ƒ modes).
- **Local dev sends nothing:** in development the component loads Vercel's script.debug.js, which only logs "[view] …" to the console and has no fetch or sendBeacon. Under local `next start`, /_vercel/insights/script.js returns 404, so nothing loads. Neither script sets cookies.
- **Privacy page:** one new "Page views" paragraph in section 2 lists what's collected (page address, referrer, filtered query parameters, approximate location, browser, OS, device type, time), says there are no cookies and that the visitor hash is discarded after 24 hours, and links to vercel.com/docs/analytics/privacy-policy. Nothing else changed.
- **Checks:** validate:content, test:content, test:checker (36/36), test:no-supabase-env (16 PASS), test:gating and build all pass.

## Pricing fallback (Prompt 56d)

- **Before:** a failed pricing_settings read showed the $8 founder offer, and checkout charged that hard-coded $8 whatever the spots. A failed get_founder_spots_left() gave 0 spots, so the card and checkout both used the standard price.
- **Now:** getActivePricing() also returns `available`, false when it falls back, and logs only an error code. The card then hides the price and the founder offer, and shows a disabled "Get Lifetime Access" button with "Pricing is temporarily unavailable. Please try again in a minute." Checkout logic is unchanged.
- **Skeleton:** neutral pulse blocks sized like the discount layout (price, struck price, badge, founder line), with no prices and no "Founding Offer" ribbon, marked aria-busy. The served page and a no-config build both show the expected states.
- **Checks:** build and test:gating pass, and test:no-supabase-env passes (16 PASS). Earlier gating runs (Prompts 55 to 56c) hit a stale server for their HTTP checks; rerun on a fresh server, they pass.

## Privacy page update (Prompt 56e)

- **Section 1:** "we do not use third-party tracking scripts" is replaced by a line saying we use Vercel Web Analytics only to count page views, served from our own domain, with no cookies, no cross-site tracking and no advertising.
- **Section 4:** now lists Vercel (hosting and Web Analytics), Supabase (sign-in, account and purchase record) and Dodo Payments (Merchant of Record), each with a link to its privacy policy. It no longer says Supabase stores progress, which still stays in the browser. "Last updated: November 2026" was already current.
- **Checks:** build passes, with the same route table as before.

## Checkout uses the real price (Prompt 56f)

- **One source:** lib/pricing-offer.ts (getPriceOffer, runCheckout) drives the pricing card, the lesson paywall, the signed-out lesson panel and createCheckoutAction. ActivePricing no longer has priceCents or isFounder, and the fallback prices are 0 with `available: false`.
- **Checkout:** when pricing is unavailable it creates no checkout and returns `pricing-unavailable` with "Pricing is temporarily unavailable. Please try again in a minute." Otherwise it charges the founder price while spots remain and the standard price after. It also refuses (`price-changed`) if the price on the page no longer matches, for example when the last founder spot went before the click. The learner then sees "The price has just changed to $12. Please check the updated price and try again.", and the button calls router.refresh(), so the new price and label appear in place without a reload. The next click charges the new price. A `pricing-unavailable` refusal also refreshes, which swaps in the disabled button and its message.
- **Paywall and sign-in panel:** the paywall uses the shared PriceRow (founder price, struck standard price, badge, founder line, or the standard price alone) and the same disabled button and message. The sign-in panel shows the live price or none. No hard-coded prices are left: public/llms.txt now reads "A founding price for early learners, then the standard price; see https://frenchproperly.com/pricing".
- **Test:** new `npm run test:checkout` (lib/pricing-offer.test.ts, 10/10). A pricing read failure calls the provider zero times, founder and standard states charge 800 and 1200, live prices are passed through, and a mismatched page price is refused.
- **Checks:** run on a fresh server after stopping orphans, all pass. test:gating, test:webhook (70/70), test:no-supabase-env (16 PASS), tsc and build, with an unchanged route table.

## Home and header links to /pricing (Prompt 57)

- **Changed:** the "Clear lessons" card (app/page.tsx) and the header "Lessons" link (app/layout.tsx) now go to /pricing. The label, component and styles are unchanged. The header has no active-link style, so nothing else needed changing.
- **Left as they are:** /lessons links in the level-page and lesson-page breadcrumbs (app/lessons/[level]/page.tsx, app/lessons/[level]/[slug]/page.tsx) and the "browse lessons" link in components/checkout-poller.tsx. Also unchanged: the /lessons/a1 links ("Try a free lesson", "Start Free Lessons"), the /lessons/b1 links after purchase (checkout success, checkout poller, the already-entitled redirect, "Continue Learning"), level and lesson links built in lib/lessons.ts, sitemap.ts and public/llms.txt.
- **Sitemap, llms.txt, metadata:** none describes the header link. llms.txt's "Lessons Directory" entry points at /lessons itself, which still works, so nothing changed.
- **Checks:** validate:content, test:safe-next (7/7), build (route table unchanged) and test:gating pass, on a fresh server after stopping orphans. /lessons, /lessons/a1 and a free A1 lesson return 200.

## Progress step 2: content index, validation, merge logic, completedAt (Prompt 57)

- **Content index:** lib/lessons.ts builds it in load() (`getProgressIndex()`, per the plan; step 3 validates against this). scripts/build-progress-index.ts (`npm run build:progress-index`) writes the committed copy, lib/generated/progress-index.json: 232,218 bytes, byte-identical across runs. Nothing imports it, so it's in no bundle. It's keyed by lesson id, not slug (8 slugs repeat across levels), with exercises in file order and the C2 writing task listed separately.
- **validate:content:** exercise ids must be `<lesson-id>-ex` plus 3 digits (this was a warning before), lesson ids are at most 120 characters and exercise ids at most 160 (0006's limits), and ids stay unique site-wide (as before, writing tasks included). It also fails on a stale or missing index, printing the command, and fails unless the totals are 326 lessons, 4,620 graded exercises and 25 writing tasks (EXPECTED_TOTALS). It warns at 80% of 0006's per-user caps. No id is positional: every exercise and writing-task id is an explicit, required frontmatter field, and the player records by id.
- **lib/progress-merge.ts:** `apply*` functions match apply_progress rule by rule, including "a tie keeps the stored row". `merge*` functions apply the same rules symmetrically (commutative, associative, idempotent), with fixed tie-breaks: larger total on a ratio tie, higher result on an equal attempt time, greater tick list on an equal doneAt. Those ties are the only places they differ from 0006. Times are accepted up to exactly +24 h, never clamped. Runs must be whole numbers with 1 ≤ total ≤ 1,000 and 0 ≤ score ≤ total. JavaScript compares times to the millisecond, Postgres to the microsecond.
- **completedAt (lib/progress.ts):** optional, set by the first passing run and never moved later. Legacy saves load unchanged, with nothing invented on load. On a legacy lesson's next run, if its best already passed, its previous last-run time is kept as completedAt (the plan's import rule) before that time is overwritten. Best-score behaviour is unchanged.
- **Tests and checks:** new `npm run test:progress` (35/35): merge laws, ties, run bounds and times, legacy local data, index determinism and staleness, using the new fixture scripts/fixtures/progress-index. All pass: validate:content, test:content, test:checker (36), test:progress (35), test:checkout (10), test:safe-next (7), test:webhook (70), test:no-supabase-env (16 PASS), tsc and build (route table unchanged), and test:gating on a fresh server.

## Progress step 3: server actions and validation (Prompt 59)

- **Lesson-key audit:** no bug, so no migration. Since progress was added (3ea1635), the local store, the player (`lessonId={lesson.id}`, from `meta.id`), the level list (`LessonStatus lessonId={l.id}`), the level cards (`lessonIds`) and 0006 (`lesson_id`, with exercise ids prefixed by it) have all used the permanent lesson id, never a slug. The colliding slugs are review-final (6 lessons), review-work (3) and review-pronouns (2). Tests cover them: distinct ids with non-overlapping exercise ids, separate local records, `wrong_lesson` for an exercise sent under the other lesson of the same slug, and no slug passed as a lesson id anywhere in app/ or components/.
- **Actions:** app/actions/progress.ts (get, sync, reset) runs on lib/progress-sync.ts (`runSync`, injectable database) and lib/progress-validate.ts (pure). The user always comes from the session; with no Supabase config every action answers `signed-out`. Ids are checked against lib/generated/progress-index.json, imported as a module. `getCurrentUser` moved to lib/current-user.ts (lib/auth.ts re-exports it) so neither action imports lib/lessons.ts. A test walks the import graph: the progress action reaches only 8 local files, with no fs and no `getProgressIndex()`, and checkout is clean too.
- **Rejections:** the whole payload is rejected (`invalid`, nothing written) for over 200 entries or 128 KiB, a bad or duplicate key, or any field outside its kind's list, which covers writing text and typed answers, even under an unknown kind. Bad entries are rejected one by one, per the plan: unknown or wrong-lesson ids, the wrong kind, totals outside 1 to 1,000, scores that aren't whole numbers or exceed the total, NaN, impossible or over-millisecond times, and times more than 24 h ahead (never clamped). Valid entries still go ahead.
- **Return contract:** `{ status: "ok", applied, rejected, rows }`. `rows` are the server's stored records for every record the valid entries name, read back in the same request, with millisecond ISO times. If the read fails, the reply is `unavailable`. Whole-user reads page through 1,000 rows at a time. docs/plans/progress.md (sections 6 and 7) now says that in step 4 the cache takes these rows, and the server wins on ties.
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (67), test:checkout (10), test:safe-next (7), test:webhook (70), tsc, test:no-supabase-env (16 PASS), build (route table unchanged; the index is in no client chunk), and test:gating on a fresh server.

## Progress step 4: store, outbox, facade, flag, privacy page (Prompt 60)

- **Store and facade:** `progressStore` (lib/progress.ts) is the plain LocalProgressStore unless NEXT_PUBLIC_PROGRESS_SYNC is exactly `on` and Supabase is configured. Then a facade loads lib/progress-wiring.ts (the Supabase session and the actions) on first use and uses SupabaseProgressStore (lib/progress-store.ts) for a signed-in user, or the local store when signed out. Writes go to a per-user cache and outbox under the Web Lock `parlons-progress-outbox`. Each key has at most one frozen in-flight entry and one pending entry. Sends hold `parlons-progress-flush` (ifAvailable), so only one tab sends. Without Web Locks there's no lock (the plan's fallback): a repeated send is a no-op on the server. The pure outbox is in lib/progress-outbox.ts; types, the local store and the shared update rules moved to lib/progress-core.ts.
- **Batches and replies:** at most 200 entries and 120 KiB per call (under the action's 128 KiB), so 450 answers go out as 200 + 200 + 50. On `ok`, applied and rejected entries leave the outbox, and the cache takes the server's rows with pending entries on top. Rejected entries are logged per user with their code and kept for display, never resent. Network errors, `unavailable` and `signed-out` back off from 30 s, doubling to 5 min. "Server Action unavailable." (Next 16's stale-action 409), a malformed reply or `invalid` pause sending until the next page load, as the plan says.
- **Accounts:** the cache, outbox and rejection log are keyed by user id and carry it inside. On sign-out, or when another account signs in, the local store answers again and every synced cache is deleted. A non-empty outbox is kept and sent only when that same account signs in again, so the next person on a shared browser sees only the browser's signed-out progress. A `wrong-user` reply stops sending. Importing signed-out progress is left for step 5.
- **Privacy page:** the Supabase line now covers learning progress for signed-in learners (scores, completion and attempt times, writing-task status, never the writing text). The Learning Progress line in section 2 also changed, because the plan (section 5) requires it in this step.
- **Real database:** `npm run check:progress-db` (scripts/check-progress-db.ts) uses a dedicated test account. In PowerShell, set `$env:PROGRESS_TEST_EMAIL` and `$env:PROGRESS_TEST_PASSWORD` (the URL and key come from .env.local; the account needs a password sign-in). It runs the validator and runSync through lib/progress-db.ts, the same queries the action uses, and checks applied rows, rejections, idempotency, apply_progress's own 25-hour rejection, text and wrong-user refusals and the whole-user read. It stops if the account already has rows (unless `-- --reuse`). Not run here. Delete its rows afterwards in the Supabase SQL editor, with the test email in all three lines:

  ```sql
  -- Test account only. If the email matches no user, nothing is deleted.
  delete from public.exercise_results      where user_id = (select id from auth.users where email = 'progress-test@example.com');
  delete from public.lesson_progress       where user_id = (select id from auth.users where email = 'progress-test@example.com');
  delete from public.writing_task_progress where user_id = (select id from auth.users where email = 'progress-test@example.com');
  ```
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (89, covering the outbox, locks, batching, server wins, rejections, retries, action not found, tabs, accounts, sign-out and flag-off parity with no fetch), test:checkout (10), test:safe-next (7), test:webhook (70), tsc, test:no-supabase-env (19 PASS, including all three actions refusing cleanly), build (route table unchanged), and test:gating on a fresh server (all three actions refuse a signed-out caller).

## Progress step 5: import on sign-in, the notice, the first-load fix (Prompt 61)

- **First load:** with sync on, four things waited for the server read (up to 3 s):
  - SupabaseProgressStore's reads, which held getAll, getLessonProgress and getWritingTask.
  - ExercisePlayer, which created the exercise run only after getLessonProgress resolved, so the exercises didn't render until then.
  - WritingTask, which restored the local draft only after getWritingTask.
  - The lesson-list and level-card badges, through getAll.

  Now reads answer from the cache at once, and a new `subscribe()` on every store tells readers when the server's copy, an import or an account switch lands. The player starts its run in its own effect, the draft loads at once, and the badges and best score refresh on change. The player's best-score line always reserves its height, and the level cards already did. The lesson-list badge still sits inline after the title, so on narrow screens it can push the description down when it first appears, as it does today with local data.
- **Import (plan section 8):**
  - The first account that signs in on a browser, or is already signed in on the first page load with sync on, is recorded in `parlons-progress-import-owner-v1`. It's set once and never changed, and only that account ever imports.
  - Records newer than the marker `parlons-progress-imported-v1` go into the outbox as import-exercise, import-lesson and writing entries, under their own keys (ie:, il:, iw:). They're written together with the marker under the outbox lock, then sent by the usual batches (200 entries and 120 KiB at most).
  - The server merges by the existing rules. A closed tab or failed send resumes from the outbox, nothing is queued twice, and writing text is never read or sent.
  - Rejected entries are logged and kept, and the rest still import.
- **Signed-out data after import:** left in place, as the plan says (decision 6). A later signed-out visitor sees only that browser's signed-out progress, never the account's (the account's synced copy is deleted at sign-out). Later signed-out work goes only to the owner, and only what's new.
- **Notice:** "We added the progress saved in this browser to your account." (the plan's wording). It's shown once, only after at least one import entry is confirmed, and never for an empty import or with sync off. If some entries were refused, it adds "A few items couldn't be added." It's a fixed line at the bottom of the page (components/progress-import-notice.tsx in the root layout, since there's no dashboard yet), with role="status", a Dismiss button and Esc, so it shifts nothing.
- **Tests and checks:** the fakes moved to lib/progress-test-fakes.ts, and the new lib/progress-import.test.ts covers claiming, first load signed in, two tabs, merge rules, no text, batches, partial rejection, resuming, re-import, sign-out, the notice and the non-blocking first load. All pass: validate:content, test:content, test:checker (36), test:progress (105), test:checkout (10), test:safe-next (7), test:webhook (70), tsc, test:no-supabase-env (19 PASS), build (route table unchanged), and test:gating on a fresh server.

## Progress step 6: /progress dashboard, header link, step 5 fixes (Prompt 62)

- **Re-import:** on every selection of the claiming account, whether a sign-in event or a page load while signed in, signed-out records newer than the marker go into that account's outbox, through the same batches and merge rules. Practice after an expired session or a sign-out is therefore imported when that account comes back. Other accounts never get it. Tests cover an expired session, signed-out practice, another account signing in first (nothing for it), the owner back (only the new practice), and a reload while signed in. Also fixed: the facade now listens for auth changes before reading the session, so a sign-in during start-up isn't missed. Until the session is known, reads answer from the last user's cache (`parlons-progress-last-user-v1`) or the signed-out store, never waiting on the wiring chunk.
- **Notice:** moved onto /progress (components/progress-dashboard.tsx), as the plan says. The bottom line on other pages and components/progress-import-notice.tsx are gone. It's still shown once, only after a confirmed import of at least one item, with role="status", Dismiss and Esc.
- **Lesson-list badge:** its slot is always rendered, `h-5 min-w-[10.5rem]` (the widest badge, "✓ Completed · 16 / 16"), so nothing shifts when it fills in, on narrow screens too.
- **/progress:** prerendered and noindex; the sitemap lists routes explicitly, so it isn't in it; llms.txt is unchanged.
  - The server builds a slim catalogue from lib/lessons.ts (id, title, link, level, unit, type, free, writing-task id), not the content index.
  - The page shows Continue, each level (with a bar, opening to its units), "Started, not finished" (up to 10), review lessons to revisit, and C2 writing tasks (status only). The figures come from lib/progress-summary.ts, which is pure and tested.
  - Signed out with sync on, it adds the plan's line, "Your progress is saved in this browser only. Sign in to keep it across devices.", with a Sign in button. With sync off or no Supabase config, it shows local progress with no invitation, because signing in wouldn't save it. That differs from the plan, which says "the same".
  - With no progress, an empty state links to /lessons/a1. Until the first read, a quiet placeholder of the same rhythm shows. Paid lessons link to their usual pages (sign-in or paywall).
  - JS: the page's own chunks are 29.4 KB raw (8.7 KB gzip). Everything the page loads, layout and framework entries included, is 311.6 KB raw (84.0 KB gzip). The index is in no client chunk.
- **Header:** "Progress" (→ /progress) between Lessons and Pricing on every page, with the same link style. The link group wraps on narrow screens.
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (116), test:checkout (10), test:safe-next (7), test:webhook (70), tsc, test:no-supabase-env (21 PASS: /progress 200 and noindex with no config), build (one new static route, /progress), and test:gating on a fresh server (/progress 200, noindex, no gated content). The plan's step 7 checklist gains "on a preview deployment with the network slowed in Chrome, exercises appear at once".

## Progress step 7 prep: session-expiry privacy fix, checklist, database size, project state (Prompt 63)

- **Privacy fix:**
  - An expired or invalid session is now handled exactly like a sign-out. When the browser's session reads as nobody, the account's synced copy is deleted; when an action or read answers `signed-out`, the facade asks the auth server (`getUser()`, new `verifyUserId` in lib/progress-wiring.ts), and if it confirms the session is gone, the same happens. If the auth server can't be reached, nothing is deleted and the send retries. Either way, the account's unsent outbox stays and is sent only under that account.
  - Before the session is known, the last user's synced copy shows only if the Supabase auth cookie holds an unexpired session for that same user. The new lib/supabase-session-cookie.ts reads it synchronously, handling chunks and the `base64-` encoding, as checked in @supabase/ssr 0.12. Otherwise signed-out progress shows.
  - Tests (lib/progress-session.test.ts, 8): the cookie reader; A's session expires and B opens the site signed out, or with B's own session, and never sees A's progress, even before the session is known; A comes back and A's unsent answer goes out under A only; a server `signed-out` confirmed by the auth server, and an unreachable auth server; an explicit sign-out as before.
- **Header:** the "Progress" link was already on every page. There's one header markup for all screen sizes with no hiding classes, and the group wraps on narrow screens. test:gating now checks it on 8 kinds of page.
- **Checklist and SQL:** docs/plans/progress.md section 13 has the numbered preview checklist (16 steps with expected results, including how to simulate session expiry), the Preview environment variables and Supabase redirect URLs (13.1), clean-up (13.3) and the table-size SQL (13.4). Step 7 in the rollout now points to it.
- **docs/project-state.md:** progress is done, pending the preview checklist; the flag stays off in Production until it passes; the storage estimates; next comes Smart practice, Daily review, the home cards and the sign-in prompt.
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (124), test:checkout (10), test:safe-next (7), test:webhook (70), tsc, test:no-supabase-env (21 PASS), build, and test:gating on a fresh server.

## Fix: practice lost across the sync flag, never sent; unit names (Prompt 64)

- **Reproduced in Chromium** (Playwright, `next start`, the test account's real @supabase/ssr cookies).
  - With the committed code, a steady flag-on browser works: the facade picked the synced store; Local Storage held the cache, the claim and the last-user hint; the sync action answered `ok` with rows; Supabase got the rows; the score survived a refresh.
  - Production's own actions, called directly as the test account, also worked. The cookie reader handled the real cookies (single, `.0`/`.1` chunks, `base64-`, URL-encoded).
  - The symptoms appeared only across a change of store:
    - Practising on a flag-on build, then refreshing on a flag-off build: the score was gone.
    - Practising signed in on a flag-off build, in a browser whose import claim belonged to another account, then switching the flag on: the score was gone and Supabase had 0 rows.
- **Root causes:**
  1. Signed-in practice saved by the browser-only store went into the shared signed-out store. That happens on a build without the flag, or on a tab loaded before the flag-on deploy was live. It was then imported only into the browser's claim owner, so for any other account it was never sent and never shown.
  2. With the flag off, the local store ignored the account's synced copy and outbox, so practice saved while the flag was on disappeared after a refresh.
  3. Found while fixing: queueImport computed `Math.max(lastCompletedAt, completedAt)`, which is NaN for a lesson never passed, so every unpassed lesson was skipped in every import (signed-out imports included).
- **Fixes:**
  - The new `BrowserLocalStore` is the flag-off store and the facade's fallback. It reads the session from the auth cookie, with no network. With a valid session for U, writes go to `parlons-progress-v1:local:<U>`, and reads show the signed-out progress plus U's local practice, synced copy and unsent outbox.
  - The synced store imports U's local key into U on selection, whatever the claim (`importLocal`).
  - Queued imports now merge instead of replacing.
  - The NaN is fixed.
  - Action calls time out after 25 s, so a call that never answers can't hold the flush lock.
- **Data from while the flag was on:** it stays in the browser (the account's cache and outbox) and on the server. With the flag off it still shows to that account's valid session and to nobody else. When the flag is back on, the outbox flushes and the account's local practice is imported. This follows the plan's rollback note (section 12), which now says so.
- **Blank unit names:** not reproduced. The data and render are complete for all six levels on production (signed out, flag off) and locally (signed in, flag on, direct load and client navigation), checked in Chromium.
  - The new unit test (every unit of every level named) and the e2e test (unit names on /progress, signed in) both pass. If it happens again, a screenshot and the browser's extensions (a translator, for example) would help.
- **Real-browser test:** `npm run test:progress-e2e` needs `PROGRESS_TEST_EMAIL` and `PROGRESS_TEST_PASSWORD` in .env.local, plus a password sign-in on that account.
  - It builds with the flag on, starts `next start` on port 3200, signs in, does a full run, refreshes (score kept), checks /progress (the lesson and all unit names), checks the Supabase row, signs out (hidden) and back in (back).
  - It leaves a flag-on build in `.next`, so run `npm run build` afterwards.
  - It's required in the plan's section 13 before the flag goes on in Production.
  - It adds the dev dependency @playwright/test 1.65.1 (Chromium only), with playwright.config.ts and e2e/progress.spec.ts. Playwright's output folders are git-ignored.
- **Tests:** lib/progress-local.test.ts (10): signed-in local writes, flag on to off, flag off to on whatever the claim, the facade fallback, the action timeout, unpassed lessons imported, merged imports, the cookie reader against cookies written by @supabase/ssr itself (single and chunked), and unit names.
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (134), test:progress-e2e (1, real Chromium and Supabase), test:checkout (10), test:safe-next (7), test:webhook (70), tsc, test:no-supabase-env (21 PASS), build, and test:gating on a fresh server.
- **Cleanup:** these runs left test rows for the test account. In the Supabase SQL editor, with the test email in all three lines:

  ```sql
  -- Test account only. If the email matches no user, nothing is deleted.
  delete from public.exercise_results      where user_id = (select id from auth.users where email = 'progress-test@example.com');
  delete from public.lesson_progress       where user_id = (select id from auth.users where email = 'progress-test@example.com');
  delete from public.writing_task_progress where user_id = (select id from auth.users where email = 'progress-test@example.com');
  ```

## Production smoke test of progress sync (Prompt 65)

- **New:** e2e/production-smoke.spec.ts, playwright.prod.config.ts (Chromium against https://frenchproperly.com, no local server) and `npm run test:prod-smoke` (credentials from .env.local). The local e2e config now ignores the smoke spec. No app code changed.
- **What the test does:** signs in as the test account, deletes its own rows first (own-row delete policy, never the service role), then runs the seven steps. It logs console errors, failed requests and every server-action response.
- **Result (26 November 2026): FAIL at step 4.**
  - 1 PASS: signed in, answered the set, "Best score 3 / 11" (a partial score).
  - 2 PASS: the score survived a refresh.
  - 3 PASS: /progress lists the lesson under "Started, not finished", and every level shows its unit names (A1 6, A2 8, B1 9, B2 8, C1 8, C2 8).
  - 4 FAIL: no exercise rows for the lesson after 30 s. No server action was called at all: the run's network log has no `Next-Action` request (only two aborted prefetches).
  - 5 to 7: not run (the test stops at the first failure).
- **Cause, seen in the deployed JavaScript:** the progress module was compiled with the flag set to `"no"` (`flag:"no"`), so `progressStore` is the browser-only store and nothing is synced. The bundle has the Prompt 64 code (`parlons-progress-v1:local:`), so it's the latest code but built without the flag on. Steps 2 and 3 passed because that store now keeps the signed-in learner's practice under the account. Production Vercel's `NEXT_PUBLIC_PROGRESS_SYNC` must be exactly `on` when the build runs (it's inlined at build), so redeploy after setting it, without reusing the previous build.
- **Cleanup:** nothing to remove on the server. The pre-run own-row delete cleared earlier test rows, and this run wrote none. The browser data lived in throwaway contexts.

## /practice hub of review lessons, home Practice card, clickable units on /progress (Prompt 66)

- **/practice** (app/practice/page.tsx, components/practice-levels.tsx, lib/practice.ts): an index of the 49 existing review lessons, with no new exercises.
  - Review lessons are found by the content's own `type: review`. A level's review is the review lesson that is the level's last lesson in course order; it goes at the end of the level as "<level> level review". Every other review lesson is its unit's review.
  - It's grouped by level, then unit, in /lessons order. Each entry shows the title, the exercise count and the learner's best (or "Not started"), and links to `<lesson>#practice`.
  - Units with no unit review show "No review for this unit yet": A1 Getting around, A2 Everyday interactions, B1 Food, culture and wrap-up, and B2 Registers and debate (each ends with its level review instead).
  - Levels are collapsible `<details>`. Paid levels show a "Lifetime access" lock for learners without access; it's a small Suspense slot with an access check, the same size either way, so the page is a partial prerender. Scores come from progressStore after mount, into fixed-width slots.
  - It uses the slim list; the content index is in no client chunk. JS: 29.8 KB raw (9.2 KB gzip) for the page's own chunks, 312 KB (84.5 KB) with layout and framework entries.
  - It's indexable, in the sitemap, and has one line in llms.txt.
- **Anchors:**
  - Levels are `#a1` … `#c2`, units `#<level>-<unit slug>` (for example `#a1-getting-started`), and level reviews `#<level>-level-review`.
  - Lessons have `#practice` (the exercise section, which already existed) and `#writing-task` (C2).
  - lib/hash-target.ts opens any closed `<details>`, scrolls the target to the top (`scroll-mt-6`; the header isn't sticky) and moves focus (the unit heading, or the "Practice" heading). It runs on a full load, after client-side navigation, and on a same-page hash change, with short retries for streamed content.
  - Checked at 1280 px and 375 px: the target sits 24 px from the top with focus on its heading.
  - A paid lesson's `#practice` shows the usual sign-in or paywall panel, with no exercises.
- **Home:** the "Smart practice" card is now "Practice" ("Every unit review in one place, with your best score."), and the whole card links to /practice, like "Clear lessons". "Daily review" is unchanged.
- **/progress:** unit names and level codes link to their /practice sections. Continue, "Started, not finished" and review links go to `#practice`; writing tasks go to `#writing-task`. A "Practice" link sits at the top. Scores are unchanged.
- **Header:** unchanged. At 375 px the three links and "Sign in" already wrap onto a second line (nav 88 px tall), so a fourth link wouldn't fit comfortably on mobile without a menu.
- **Tests:**
  - lib/practice.test.ts (6): all 49 review lessons listed once and nothing else, level reviews last, every unit named and present in order, unique anchors, exercise counts and links.
  - test:gating: /practice 200 with no paid content, every review linking to its own page, the lock shown signed out, indexable.
  - test:no-supabase-env: /practice 200.
  - test:progress-e2e: from /progress, "Getting started" opens /practice at the unit (open, in view, focused), and its review lands on the exercises (in view, focused).
  - The e2e and smoke specs now find unit names whether they're links or text.
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (140), test:progress-e2e (then npm run build), tsc, build (new ◐ /practice), test:no-supabase-env (22 PASS), test:gating on a fresh server, test:webhook (70), test:checkout (10), test:safe-next (7).

## Pricing: lifetime price as fast as the free card; duplicate-charge access fix; /practice wording (Prompt 67)

- **Measured cause:**
  - The free card is prerendered. The lifetime card waited, in a Suspense, on four Supabase calls in a row: getUser, then pricing_settings, then get_founder_spots_left, then the entitlement check.
  - Vercel runs the functions in **iad1** (Washington; `x-vercel-id: hkg1::iad1::…`). The Supabase database is in **ap-northeast-2** (Seoul; its address is in AWS's ap-northeast-2 ranges). Every call crossed the Pacific.
  - From here, each call took about 150 ms warm and 150–420 ms cold. Before the change, the lifetime card arrived at 3.4 s cold and 1.2–1.9 s warm on production, and 765 ms cold and 317 ms warm on local `next start`.
- **Caching:**
  - New lib/shared-pricing.ts. `getSharedPricing` is a `use cache` function, cached for all visitors with `cacheLife({ stale: 60, revalidate: 60, expire: 300 })` and tagged `pricing`. It reads pricing_settings and the founder spots in parallel with a cookie-free anon client (lib/pricing-source.ts).
  - It's filled while the page prerenders, so the price, the struck price, "Save 33%", the founder line and the ribbon are in the static shell with the free card. /pricing now builds as ◐ with a 1 m revalidate and 5 m expire.
  - On a failure the function returns `{ ok: false }` with `cacheLife` expire 0, which Next.js leaves out of the prerender and its default handler never stores. So a failure is never cached and the "temporarily unavailable" state is computed per request. (A throw from `use cache` during prerender fails the build, as the no-config test showed, so it never throws.)
- **Invalidation:** the payments webhook route calls `revalidateTag("pricing", { expire: 0 })` after a `granted`, `revoked`, `revoked_out_of_order` or `disputed` outcome.
- **Per-visitor slots:** on /pricing only the button streams: a sign-in link, the buy button, or "You have lifetime access". Its slot is reserved at `min-h-[6.75rem]`.
  - `getCurrentUser` answers null at once when no `sb-…-auth-token` cookie exists, so signed-out visitors make no auth or entitlement call.
  - The user and the shared price are read in parallel.
  - The lesson gate uses the shared price too (entitlement and price in parallel). The gated body itself still waits on the access check, which decides what to show.
  - The /practice locks stream on their own, with the list in the first pass.
  - Checkout still reads the live price and refuses with price-changed; a test confirms a cached old price can't be charged.
- **After:**
  - Local `next start`: the lifetime price arrives in the same chunk as the free card, at 7–16 ms warm and 155 ms on the first request after start. The signed-out slot follows at 21–35 ms.
  - Production: not measured, since it isn't deployed. With the price in the prerendered shell, it should arrive with the free card (about 0.12 s warm).
  - Further gain for signed-in visitors: set the Vercel function region to icn1 (Seoul), next to Supabase, under Project → Settings → Functions.
- **Entitlement:** lib/entitlement.ts `hasActivePurchase` uses `.eq("status", "active").limit(1)`, so at least one active purchase means access. Refunded and disputed stay excluded, and errors fail closed. lib/purchases.ts `hasActiveEntitlement` uses it. Tests cover one active, two active, active plus refunded, all refunded, disputed, another user's purchase, and an error.
- **/practice:** the four units with no review (A1 Getting around, A2 Everyday interactions, B1 Food, culture and wrap-up, B2 Registers and debate) now say "Covered by the <Level> level review", a same-page link to `#<level>-level-review` that opens, scrolls to and focuses that review.
- **Tests:**
  - lib/pricing-cache.test.ts, in test:checkout (23 with the existing ones): a stale cached price is refused; the loader reads in parallel and throws on each failure; which outcomes invalidate; the route wires the invalidation; the entitlement cases.
  - test:gating: the price is in the first pass before any streamed part, the signed-out slot is the sign-in link, the /practice list comes first, and the paid lesson's sign-in panel shows the shared price.
  - test:no-supabase-env: /practice shows the new wording.
  - test:webhook: its module hook now resolves `next/cache`.
- **Checks:** all pass. validate:content, test:content, test:checker (36), test:progress (140), tsc, build, test:no-supabase-env (22 PASS), test:gating on a fresh server, test:webhook (70), test:checkout (23), test:safe-next (7). test:progress-e2e and test:prod-smoke were not run, as asked.

## Daily review plan (Prompt 68), plan only

- **New:** docs/plans/review.md. No code, migration or content changed.
- **Audit:**
  - saved_vocab is unused by any code or UI. It has user_id, vocab_id, lesson_id and saved_at, with primary key (user_id, vocab_id), and RLS that allows reading, inserting and deleting your own rows, with no update.
  - Vocab lives in lesson frontmatter (`{ id, fr, pron, en, group?, note? }`), rendered by `<VocabTable>`. Gender comes from the article in `fr`, except 190 `l'` entries. 756 entries hold variants.
  - 5,228 items (A1 805, A2 663, B1 868, B2 1,028, C1 902, C2 962). Without the 373 glossary entries, 4,855 are card candidates, 81 of them repeats of an earlier French entry.
  - The ids are already explicit (`<lesson-id>-v001`), unique and validated. Only a "never removed or renamed" check is missing.
- **Recommendations:**
  1. Cards come automatically from lessons the learner has practised.
  2. French → English, self-graded, with gender shown and not tested.
  3. Leitner, 5 boxes (1, 3, 7, 16, 35 days), 10 new cards a day, at most 60 reviews a day, 20-card sessions.
  4. A1 and A2 for everyone; paid levels with access only, with card text sent only after an access check; signed-out cards stay in the browser.
  5. A new `review_cards` table plus `apply_review()` (later review wins whole, a 6,000-card cap), reusing the progress outbox, facade, flag and import rules. saved_vocab is kept for a v2 manual source.
- **Size:** about 230 B per card, about 69 KB for a typical learner and about 1.1 MB for one with every card. 1,000 typical users come to about 152 MB in total (cards, progress, and the 13 MB used now) of 500 MB.
- **Rollout:** 6 steps: migration, content ids and validation, scheduler and local store, sync, pages, and the wrap-up with e2e and prod smoke.
- **Open questions:** 6, in the plan's section 9.
- **Checks:** validate:content and build pass (nothing else changed).

## Daily review step 1: decisions and migration 0008 (Prompt 69)

- **Decisions** (docs/plans/review.md section 9, which replaces the open questions):
  - Automatic cards from practised lessons only. Glossary entries excluded. No gender for the 190 `l'` entries.
  - 10 new cards a day, at most 60 reviews a day, 20-card sessions plus "Do another 20".
  - French → English, self-graded, with "Not yet" back to box 1 and intervals of 1, 3, 7, 16 and 35 days.
  - The /review empty state links to /practice.
- **Card id for repeats:** entries become one card only when both the French and the English match after normalising (NFC, lower case, curly apostrophes made straight, `. , ; : ! ? … " « » ( ) [ ]` made spaces, spaces collapsed, accents, hyphens and apostrophes kept). The card id is the vocab id of the earliest matching entry in course order at first publication, frozen in a committed card map (step 2). 38 entries merge, so 4,855 eligible entries make 4,817 cards.
- **0008_review_cards.sql** (one transaction, safe to re-run):
  - Table `review_cards (user_id, card_id, lesson_id, box 0–5, due_at, last_reviewed_at, review_count, lapse_count, created_at)`, with primary key `(user_id, card_id)`. Checks: the card-id format, lesson_id equal to the card id's prefix, box 0 if and only if never reviewed, and lapses ≤ reviews.
  - RLS is forced, with read-own and delete-own policies. Everything is revoked from public, anon, authenticated and service_role, then select and delete are granted to authenticated.
  - `apply_review(jsonb)`: security definer, empty search_path, the user only from `auth.uid()`, execute for authenticated only, at most 200 entries per call.
    - It checks ids, box, counts, and times: lastReviewedAt at most 24 h ahead, never clamped; dueAt within 24 h for box 0 and 400 days otherwise.
    - The cap is 6,000 cards per user, checked on insert.
    - Merge: the later last_reviewed_at wins whole; a tie, or an unreviewed entry against a stored card, keeps the stored state; the counts take the max.
    - It returns applied keys and rejected codes (bad_item, bad_id, bad_box, bad_count, bad_time, future_time, cap_reached, invalid).
- **Rollback:** supabase/rollback/0008_review_cards.sql, and rollback_all.sql now covers 0001 to 0008.
- **rls.sql** now needs 0001 to 0008. It checks:
  - apply_review's properties and that review_cards is in the exact privilege list (authenticated: SELECT and DELETE; anon and service_role: nothing);
  - direct insert and update refused for each user; the bad-entry codes; box 0, the first review, a resend, an older state, a tie, an unreviewed entry, a newer review, and 23 h ahead stored as sent;
  - the cross-user read, delete and insert refused, and an entry naming the other user written for the caller only;
  - user C at 6,000 cards (a new card refused, an existing one updated); anon and service_role refused on the table and the function;
  - own-row delete, and the cascade on account deletion. It ends in ROLLBACK.
- **docs/db-setup.md:** the 0008 step and order, the owner's SQL-editor steps (run 0008, then rls.sql, then the Security Advisor), a review_cards size query, and the undo.
- **Checks:** validate:content and build pass (no app or content change). The SQL hasn't been run here, since there's no local Postgres.

## Daily review step 2: card catalogue, id stability and content checks (Prompt 70)

- **Catalogue:** `npm run build:review-cards` (scripts/build-review-cards.ts, plain Node, works in PowerShell) builds the cards with lib/review-catalogue.ts.
  - Glossary entries are excluded. Entries merge only when the French and the English both match after the plan's normalising.
  - The card id is a card id already published among the matching entries, otherwise the earliest entry's vocab id in course order.
  - Each card has: id, lessonId, level, fr, en, the optional pron, group and note, and vocabIds.
  - Totals: 5,228 vocab items, 4,855 eligible, 4,817 cards. Two runs give byte-identical files.
- **Files** (lib/generated/):
  - review-cards-free.json: A1 and A2, 1,430 cards, 310 KiB. It may be bundled later.
  - review-cards-paid.json: B1 to C2, 3,387 cards, 791 KiB. It's imported only by lib/review-cards-server.ts, which starts with `import "server-only"`. Nothing calls it yet.
  - review-published-ids.json: every vocab id and card id, by lesson, in course order.
- **Id stability:**
  - A published card id stays put when an earlier or a later lesson adds a matching entry; the new entry joins the card.
  - If an edit makes two published cards match, both are kept.
  - An entry that stops matching becomes its own card, and the old card keeps its id.
  - The build script stops and writes nothing if a published id disappeared or moved.
- **validate:content (check 13):** it fails on any of these, printing what changed or the command to run:
  - card ids that aren't unique, or break 0008's format or lesson-prefix rule;
  - fr or en missing, or an empty string;
  - more cards than 0008's cap;
  - stale files (it prints `npm run build:review-cards`);
  - a published vocab id or card id that's gone, has moved lesson, or is no longer a card;
  - changed totals: to change them deliberately, update EXPECTED_REVIEW_TOTALS in scripts/validate-content.ts and rebuild.
  - The 160-character id limit now covers vocab ids too, and the check prints a "Review:" totals line.
- **test:review** (scripts/review-cards.test.ts, scripts/review-bundle.test.ts, fixture scripts/fixtures/review-cards), 15 tests:
  - determinism; glossary exclusion; the merge rule (same French, different English stays separate; case, punctuation and curly apostrophes match);
  - stable ids for an earlier or later matching entry; published-id protection (removed, made glossary, moved); stale files; totals; the free/paid split;
  - only lib/review-cards-server.ts imports the paid file, and nothing review-related is in public/;
  - the client-bundle walk.
- **Client-bundle test:** it walks .next/static and public/ for paid card text: string literals in JS (JSON inside a literal and \u escapes included), and whole words elsewhere. Text that's also a free card's is skipped.
  - A card counts as leaked when its French (2 or more words) or its English (3 or more words) appears, or both its sides appear. Single words such as "online", "or" and "large" matched code and CSS, and "an account" matched llms.txt, so they don't count alone.
  - Coverage: 3,155 paid cards detectable from one side, 225 only as a pair, 7 not at all (both sides are free text or the same single word).
  - A planted-leak self-test passes. Result: no paid card text found.
- **0008:** after the owner's fix at line 196, I checked the rollbacks and rls.sql for a CASE inside an IF or ELSIF condition. There are none: every other CASE is in an assignment, a declaration or a SELECT.
- **docs/plans/review.md:** status updated, with a note under step 2 on the names as built (one free file for A1 and A2, not one per level).
- **Checks:** all pass.
  - validate:content, test:content, test:checker (36), test:review (15), test:progress (140), tsc and build (357/357).
  - test:no-supabase-env, test:gating (on a fresh build and server), test:webhook (70), test:checkout (23) and test:safe-next (7).

## Daily review step 3: scheduler and local store (Prompt 71)

- **lib/review-scheduler.ts** (pure):
  - **Leitner:** boxes with intervals of 1, 3, 7, 16 and 35 days. "I knew it" moves the card up one box (box 5 stays at 5). "Not yet" sends it to box 1 and counts a lapse.
  - **Choices where the plan was silent:**
    - A new card (box 0) goes to box 1 on either first answer.
    - A new card's first "Not yet" isn't a lapse.
    - A "Not yet" card comes back once at the end of the session (plan section 3). The repeat doesn't change its schedule or count towards the limits.
  - **Days:** the device time zone's calendar days (Intl, `calendarFor`).
    - Due means dueAt falls on or before the end of today.
    - The next due time is the start of the local day `interval` days on, by calendar, so it holds across daylight-saving changes and in zones where midnight is skipped.
  - **Limits:** 10 new and 60 reviews per local day, counted as distinct cards in a daily log. Cards from an earlier batch that haven't been answered yet count too.
  - **Sessions:** `buildSession` gives up to 20 cards: due cards first (oldest due first, then course order), then new cards in course order. Calling it again with the earlier batches excluded is "Do another 20".
  - **Deck:** `deckAdditions` adds the cards of practised lessons (an answered exercise or a finished run), including the cards their entries joined in other lessons.
    - Paid cards are added only with access, and `cardAllowed` keeps them out of every session without access, even when their state exists.
    - The data is the new lib/generated/review-card-ids.json (ids and levels by lesson, no text, 52 KB), built by build:review-cards and checked by validate:content as the fourth review file.
  - **Merge:** `applyReview` is apply_review's rule. `mergeReview` (commutative, associative and idempotent) differs only on an exact tie of lastReviewedAt: the higher box wins, then the later dueAt. Neither validates (the server's checks stay in 0008), times are compared in milliseconds, and lesson_id and created_at aren't client state.
  - **Clock:**
    - Review times are never more than 24 hours ahead of the device's clock.
    - If the clock went backwards since the last answer, the review time is 1 ms after the stored one, so the answer still wins.
    - A clock more than 24 hours fast will be rejected by 0008 (future_time) in step 4. Up to 24 hours fast is accepted and can win over correct answers for that long.
    - A slow clock makes due cards come up early and can lose a merge.
- **lib/review-store.ts:** a `ReviewStore` interface and `LocalReviewStore`.
  - Signed out, cards go under `parlons-review-v1`. Signed in (a valid session from the cookie, no network), they go under `parlons-review-v1:local:<userId>`, with the owner inside the value. Reads merge in the signed-out cards, as progress does.
  - The store keeps ids, boxes, times and counts only, packed as `[box, dueMs, lastMs, reviews, lapses]` per card, grouped by lesson. No card text.
  - Legacy, empty, wrong-owner and broken values load as empty, and bad entries are dropped one by one. Blocked or full storage doesn't throw.
- **Sizes in localStorage:**
  - Every card, at worst: 232,115 characters (227 KiB).
  - Progress for everything practised: about 646 KiB.
  - About 873 KiB together, or about 1.5 MB if a signed-in learner also has the synced progress cache. That's well inside the usual 5 MB.
- **Import-graph test** (scripts/review-imports.test.ts):
  - It walks every "use client" module in app/, components/ and lib/ and everything they import (static, re-export, dynamic and require; type-only imports skipped; the walk stops at "use server" actions).
  - It fails if review-cards-paid.json, review-cards-free.json or lib/review-cards-server.ts is reachable. A planted-graph self-test passes.
  - Result: 8 client entries, 27 client modules, none of the three reached.
  - The step 2 text-search test now skips test files.
- **docs/plans/review.md:** the status line, section 10 (as built in step 3) and section 11 (the rules for later steps: only the session's card text is fetched; the import graph is the guarantee and the build text scan is the backup; the text action checks access and takes at most 20 ids).
- **test:no-supabase-env** now rebuilds a normal build when it finishes, so test:gating runs straight after it.
- **test:review:** 38 tests in 5 files: scheduler, store, catalogue, import graph and bundle scan.
- **Checks:** all pass.
  - validate:content, test:content, test:checker (36), test:review (38), test:progress (140), tsc and build (357/357).
  - test:no-supabase-env (it ends with the normal rebuild), test:gating (on a fresh server, straight after it), test:webhook (70), test:checkout (23) and test:safe-next (7).

## Daily review step 4: server actions, sync, import, and the daily-limit fix (Prompt 72)

- **A. Daily limits:** the limits (10 new, 60 reviews) count only cards answered that local day.
  - Cards drawn into a session and not answered don't count.
  - The day's log keeps the drawn cards (`drawn`, written by the new `recordDrawn`), and `buildSession` offers the drawn, unanswered ones first, in their order, then due cards, then new ones.
  - The old test that counted pending cards was replaced, and a test for a reopened /review was added.
- **B. Server actions** (app/actions/review.ts: `getReviewAction`, `syncReviewAction`, `resetReviewAction`; the core is in lib/review-sync.ts and the queries in lib/review-db.ts):
  - The user comes from the session; without Supabase config the actions answer `signed-out`.
  - Validation uses lib/generated/review-card-ids.json, imported as a module.
  - **Payload, rejected whole:** bad shape, 0 or more than 200 entries, more than 128 KiB, a key that isn't `r:…`, a duplicate key, or any field outside the eight allowed (so card text or a user id is refused).
  - **Per entry:** `bad_item`, `bad_id`, `unknown_id`, `wrong_lesson`, `bad_box`, `bad_count`, `bad_time` (at most millisecond precision), `future_time` (lastReviewedAt more than 24 h ahead; dueAt as in 0008) and `no_access`.
  - **Paid cards:** access is checked at most once per call, and only when a paid card is involved. Writes without access are rejected per entry (`no_access`); reads leave paid cards out, and unknown stored ids too.
  - **Reply:** `{ status, applied, rejected, rows }`, with rows read back in the same request and millisecond ISO times.
  - `isFreeLevel` moved to the new lib/free-levels.ts (lib/lessons.ts re-exports it), so neither the action nor the client store imports lib/lessons.ts.
- **C. Synced store** (lib/review-sync-store.ts, `SupabaseReviewStore` and `ReviewSyncFacade`; the pure outbox and keys are in lib/review-outbox.ts):
  - The flag is `NEXT_PUBLIC_REVIEW_SYNC=on`, separate from progress and off by default, exported from lib/review.ts. lib/review-wiring.ts reuses the progress auth wiring.
  - **Reused from progress:** `browserEnv`, the timings (1 s debounce, 30 s to 5 min backoff, 25 s timeout), `isActionNotFound` (the 409 pause) and the import-claim key.
  - **Outbox:** one key per card (`r:<cardId>`), holding whole states, so resends and imports merge with `mergeReview`. One in-flight and one pending entry, Web Locks for the outbox and the flush, batches of at most 200 entries and 120 KiB. The server's rows win, with pending entries on top.
  - **Rejections:** logged, kept for display and never resent. A malformed reply or an invalid payload pauses sending.
  - **Accounts:** per-user cache, outbox and rejection keys. Early reads trust the last account only while the cookie holds its unexpired session. Other accounts' caches are swept on every switch. A `signed-out` reply is checked with the auth server and handled as a sign-out (the cache goes, the unsent outbox stays for that account). A `wrong-user` reply stops sending.
  - **Flag off:** `LocalReviewStore`, now also showing the signed-in account's synced cache and unsent outbox.
  - **Import:** signed-out cards go to the owner of the progress import claim (`parlons-progress-import-owner-v1`, the same key, set by the first account if it's unset; never a second claim). They're queued with the `parlons-review-imported-v1` marker under the lock, so an interrupted import resumes and nothing is queued twice. An account's own local key always goes to that account and is then removed.
  - The first load never waits: reads answer from the trusted cache or the local store while the wiring loads.
- **D. check:review-db** (scripts/check-review-db.ts): the test account from .env.local, through runReviewSync and runReviewGet with the real access check and lib/review-db.ts.
  - It checks read-back, an unknown id, a 25 h future time (validator and apply_review), card text refused whole, another user, a paid card without access (forced off if the account has access), idempotency, an older state, the whole-user read, and the 6,000 cap (filled with made-up ids through apply_review; an update still works at the cap).
  - It deletes the account's cards at the end with its own delete policy. Not run here.
- **HTTP:** test:gating and test:no-supabase-env check the review actions refuse a signed-out caller. That check passes trivially for now: no page loads the actions yet, so they aren't in the build's manifest. It becomes real in step 5.
- **test:review** (77 tests):
  - review-sync: validation, `no_access`, the contract, `cap_reached`, a malformed database reply.
  - review-sync-store: local first, the frozen in-flight entry, batching, the server winning, rejections, `no_access`, backoff, the 25 s timeout, the 409, malformed and invalid pauses, two tabs.
  - Facade and flag: the first load, accounts, sign-out, session expiry, wrong-user, the import claim and its reuse, resuming, local-key import, the flag both ways, no wiring or fetch with the flag off, signed-out parity, lib/review.ts off by default.
  - The import-graph test also proves the review action loads no `fs`, no lib/lessons.ts and no card text, and that lib/review.ts as client code reaches neither card text nor lib/lessons.ts.
- **Docs:** docs/plans/review.md (status line and section 12) and docs/db-setup.md (how to run check:review-db).
- **Checks:** all pass.
  - validate:content, test:content, test:checker (36), test:review (77), test:progress (140), tsc and build (357/357).
  - test:no-supabase-env (ending with the normal rebuild), test:gating (on a fresh server), test:webhook (70), test:checkout (23) and test:safe-next (7).

## Daily review step 5: /review, card text, home card, the /progress line, real-browser test (Prompt 73)

- **0. Verification:** the "access forced off" path in check:review-db can't be reached by a request.
  - Both review actions build the access check only from the session (`accessFor(s.supabase, s.userId)`), and the text action only from `getCurrentUser`.
  - No action argument, header, query or request-time environment read changes it. A payload field such as `hasAccess` rejects the call (`unexpected_field`).
  - The forced-off function exists only in the script, as its own injected dependency. Nothing was removed. lib/review-text.test.ts pins the action sources and the payload refusal.
- **1. Card text:** `getCardTextAction` (app/actions/review-text.ts; the core is lib/review-text.ts).
  - It takes up to 40 unique card ids and returns `{ status: "ok", cards: { id: { fr, en, pron?, group?, note? } }, access }`.
  - Free cards come back for anyone, also with no Supabase config. Paid cards come back only after one access check per call, which fails closed; otherwise they're left out.
  - It's the only reader of lib/review-cards-server.ts, so app/actions/review.ts stays free of card text.
  - /review fetches a batch's text in one call before its first card, and again for "Do another 20". The text is kept in memory only.
- **2. /review** (app/review/page.tsx, static, noindex, not in the sitemap; components/review-session.tsx; the pure logic is in lib/review-session.ts):
  - The header shows "N due today · M new cards left today". The card has the French, the pronunciation and the group; "Show answer" reveals the English and the note in a space that's always kept.
  - Space or Enter shows the answer, then 1 (Not yet) or 2 (I knew it). The buttons are 56 px tall. "7 / 20" is shown, with a polite live region, and the card is focused after each step.
  - A "Not yet" card is repeated once at the end. The summary shows reviewed, known and the next due day, then "Do another 20" or "All done for today" with a link to /practice. The empty state uses the plan's text.
  - Offline or a failed fetch shows "Couldn't load your cards. Check your connection and try again." with Retry. Answers are already saved locally.
  - Signed out with sync on, a sign-in line appears below the card.
  - **Paid cards:** the batch is built as if the learner had access, and the text reply's `access` decides. Without access the batch is rebuilt from stored free cards, so no paid card is shown or its text returned.
  - The access answer is remembered per user in `parlons-review-access-v1`, for counts only.
- **3. Home:** the "Daily review" card links to /review ("A few minutes a day to keep the words you've learned."); the old text promised more.
- **4. /progress:** a "Daily review:" line at the top, linking to /review ("N cards due today", "No cards due today", or nothing before any lesson is practised). It's read in the same pass as progress, so nothing shifts.
- **Privacy page:** it now says the daily review keeps card states (word, box, due time, counts) locally and, signed in, in Supabase.
- **5. HTTP checks are now real:**
  - test:gating: sync, get and reset refuse a signed-out caller. Card text gives a signed-out caller free text, never paid text (`access:false`), and refuses 41 ids. /review is noindex, holds no card text, and isn't in the sitemap.
  - test:no-supabase-env: the review actions are in the build and refuse; free card text works and paid text doesn't come back; /review renders.
- **6. Real-browser test:** e2e/review.spec.ts, with the shared sign-in and run helpers moved to e2e/helpers.ts. test:progress-e2e builds with both flags on.
  - Signed in: practise A1 "alphabet and accents"; /review shows "1 / 10" and "0 due today · 10 new cards left today". Answer four (one "Not yet", so "5 / 11"), refresh: "1 / 6", the counts right, and none of the answered cards.
  - Finish: "6 cards reviewed, 6 known.", "All done for today", "Next cards due tomorrow." Ten rows have box ≥ 1 in Supabase. /progress says "No cards due today". After signing out, /review shows the empty state and the sign-in line.
  - Cleanup deletes review_cards and the progress rows with the account's own delete policies, and checks 0 are left.
  - **Without access** (signed out, whatever the account has): a seeded paid card never appears ("1 / 1", the free card only), and its text is in neither the page nor any action reply. At 375 px there's no sideways scroll and the card keeps its size and position when the answer is shown.
  - **Offline** (action calls fail): the message and Retry appear, the earlier answer is kept, and after Retry the remaining card shows.
- **JS** (gzip, beyond the home page's): /review 23 KiB, mostly the 52 KB id index. /progress grows by the same index and the review store (24 KiB beyond home now).
- **test:review** (90 tests): it adds lib/review-text.test.ts (free, paid with and without access, the check failing, 40 ids, bad input, no config, the access verification) and lib/review-session.test.ts (counts, the /progress line, the empty and done states, the provisional batch, reveal and grade with the repeat, the keys, the summary, the next due day). The import-graph test now also proves the text action reads the card files on the server only.
- **Checks:** all pass.
  - validate:content, test:content, test:checker (36), test:review (90, on the flag-on and the normal build), test:progress (140), test:progress-e2e (4 of 4, then `npm run build`), tsc and build (358/358).
  - test:no-supabase-env, test:gating (on a fresh server), test:webhook (70), test:checkout (23) and test:safe-next (7).

## Daily review step 6: wrap-up, production smoke test, docs (Prompt 74)

- **test:prod-smoke** (e2e/production-smoke.spec.ts): the progress part and a new review part now run in order (serial). The review part prints PASS or FAIL per step:
  - **R0:** reads the value the live build inlined for NEXT_PUBLIC_REVIEW_SYNC from /review's JavaScript (the createReviewStore call whose loadWiring loads createReviewWiring). Unless it's exactly "on", it fails at once with "Review sync is not on in production; set it to exactly on and redeploy without the build cache."
    - Checked on local builds only: a normal build reads as the unset property, and a build with the flag on reads `"on"`.
  - **R1:** practise A1 "greetings" (8 cards, none shared), open /review, answer 3, refresh: it resumes at "1 / 5", with "0 due today · 5 new cards left today" and none of the answered cards.
  - **R2:** finish; "5 cards reviewed, 5 known.", and 8 rows with box ≥ 1, read through the account's own session.
  - **R3:** a second browser context shows the same /progress "Daily review" line as device 1 (it would offer the 8 cards as new if the rows hadn't synced), and "All done for today" on /review.
  - **R4:** sign out on device 1; /review shows the empty state and the sign-in line.
  - **R5:** delete the account's review_cards and progress rows with its own delete policies, and check 0 are left. On a failure it prints the cleanup SQL for all four tables.
  - Not run here: the owner runs it after turning the flag on.
- **docs/plans/review.md:** the status line (steps 1 to 5 done, step 6 pending the owner's production run), each rollout step marked, and section 14 (the smoke test, and what's deliberately out of v1: manual saving, English → French and typed answers, gender for the `l'` words, audio, streaks and a synced daily log).
- **docs/project-state.md:** a Daily review entry in the status (what's built, the tests, the flag off in Production until test:prod-smoke passes, access, the storage estimate, what's next), and the next-steps lines updated.
- **docs/db-setup.md:** section 7 has a combined size query for the three progress tables and review_cards (rows, learners, size with indexes, average per learner), with the estimates to compare against, next to the existing review_cards query.
- **Content follow-up, recorded, not done:** the new docs/review-content-todo.md lists gender notes for the `l'` words: 190 vocab entries, 189 cards (A1 36, A2 16, B1 19, B2 23, C1 60, C2 35), 141 of them with no note. It covers what to add, the rules (text only, rebuild the catalogue), and native review of every gender.
- **No app code changed.**
- **Checks:** validate:content, test:review (90), tsc and build (358/358) pass.

## Fix the review flag check in test:prod-smoke (Prompt 75)

- **Cause:** R0 looked for the inlined NEXT_PUBLIC_REVIEW_SYNC value in /review's JavaScript. Production's bundle didn't match the pattern, which only had to hold for the two local builds it was checked on, so R0 failed although review sync was on: the same run showed `getReviewAction` answering `{"status":"ok","cards":{}}` on both devices.
- **New R0 (behavioural):** signed in as the test account, it opens /review and waits up to 10 s for a server action reply (a POST with a `Next-Action` header) whose body has `"status":"ok","cards":{`. That's `getReviewAction`, which the review store calls only when sync is on; with the flag off it makes no network calls.
  - If no such reply arrives, R0 fails with the same message: "Review sync is not on in production; set it to exactly on and redeploy without the build cache."
  - It runs before anything is written. The bundle-reading helper (`liveReviewFlag`) is removed.
- **Progress:** unchanged. The progress part never read the bundle's text; it checks behaviour (the rows on the server, the second device).
- **No app code changed.** test:prod-smoke wasn't run here.
- **Checks:** tsc passes, and `npx playwright test --list --config playwright.prod.config.ts` lists both tests ("progress sync on the live site", "daily review on the live site").

## Pricing v2, step 1: founding deadline, countdown, banner, paid-only daily review; the subscription plan (Prompt 76)

**Part A: built.**
- **Migration 0009** (supabase/migrations/0009_founder_deadline.sql, with its rollback; rollback_all now covers 0001 to 0009):
  - It adds `pricing_settings.founder_ends_at` (not null), set to 2026-12-31T16:59:00Z.
  - A trigger, `guard_founder_deadline`, refuses any change unless the transaction sets `app.allow_founder_deadline_change` (only a migration does).
  - rls.sql needs 0009. It checks the value, the not-null, the guard's properties, a refused change, a deliberate change (undone), and that anon reads the column but can't change it.
  - The owner fixed 0009 before running it: `pg_catalog.coalesce` isn't valid, because COALESCE, GREATEST, LEAST and NULLIF are SQL syntax, not functions. The owner then ran 0009 and rls.sql (all passed) and the test-account grant.
  - **SQL checks:** every migration, rollback, rls.sql and the db-setup.md SQL parse with the real Postgres parser (libpg_query in the scratchpad, not a project dependency), and a planted CASE-in-IF bug is caught. The new `npm run check:sql` (no dependencies) flags schema-qualified COALESCE, GREATEST, LEAST or NULLIF; 24 SQL sources are clean.
- **The deadline, enforced on the server:**
  - lib/pricing-offer.ts has three states: `founder` (spots > 0 AND now < founder_ends_at), `ended` (`deadline` or `sold-out`) and `unavailable`. The old "standard lifetime price" state is gone.
  - Every decision takes an explicit time. The 60-second shared cache holds the numbers, the spots, the deadline and when it was read (`readAtMs`), never the "is it live" answer.
  - **Checkout** (`runCheckout(…, Date.now())`) refuses $8 after the deadline, or once the spots are gone, with `price-changed` and "The founding offer has ended. A new plan is coming soon.", even from a page opened before. Tested with an injected clock (1 ms before and after, after the deadline whatever the spots, and the spots running out first).
  - **Pages:** lesson access and the pricing button slot use the request's time (after `connection()`). The prerendered price uses `readAtMs`, and the browser re-checks on its own clock.
  - A missing or bad deadline fails closed: pricing shows as unavailable (seen at build before 0009: code 42703).
  - The struck-through "$12 regular price" and "Save 33%" are removed: there's no lifetime price after the offer to compare with.
- **Countdown** (components/founder-offer.tsx; the clock hook is components/use-founder-clock.ts):
  - "Founding offer ends in 12 days 4 hours" (hours and minutes in the last 24 hours), plus "Ends 31 Dec, 23:59 Bangkok time". The server renders it in Bangkok time, then the browser switches to the visitor's zone and city ("17:59 Paris time").
  - The spots line reads "Founder price for the first 100 learners."
  - It updates each minute and exactly at the deadline, with no hydration mismatch (the first browser render uses the server's time).
  - Screen readers get one static sentence ("The founding offer ends on 31 December 2026 at 23:59 Bangkok time."); the ticking text is aria-hidden, with no live region.
  - At zero on an open page it switches to "The founding offer has ended. New plan coming soon." with a disabled button, and the page no longer offers $8.
  - The FAQ, the card's bullet, the paywall and the sign-in panel ("$8 founding price until 31 December 2026") are updated. llms.txt states the 31 December 2026 end, with no price numbers.
- **Reminder banner** (components/founder-banner.tsx, founder-banner-slot.tsx, lib/founder-banner.ts):
  - A slim region at the top of every page: "Founding offer: $8 for lifetime access, ends in 12 days. See pricing →" with a Dismiss button.
  - It shows only while the offer is live, never on /pricing or /checkout, and never for learners with access.
  - It's rendered on the server from the cached price only, so pages stay prerendered. They now revalidate each minute with the price.
  - An inline pre-paint script hides it before first paint when it's dismissed (3 days) or for a learner remembered to have access (with a session cookie), so nothing shifts. It's back in the last 48 hours even if dismissed.
  - The access check (`getAccessAction`, new app/actions/access.ts) runs in the background, only with a session cookie, so signed-out visitors make no call. The answer is remembered in `parlons-access-v1`, shared with the review and /progress.
  - Fixed during the browser test: the banner's clock ticks once a minute, so a fresh dismissal was "ahead" of it and ignored by the wrong-clock guard. Dismissals up to a day ahead now count.
- **Daily review for paid learners only:**
  - `syncReviewAction`, `getReviewAction` and `getCardTextAction` require access for every card, free-level ones included. Writes are rejected per entry as `no_access`, and reads and text return nothing (`cards: {}`). Stored rows are untouched and come back after a purchase.
  - /review checks access at request time in a streamed slot. Without access it shows "Daily review is part of lifetime access: a few minutes a day to keep the words you've learned.", the price with its countdown, "See pricing", and (signed out) "Already have access? Sign in". No deck is built and no text is fetched; cards in the browser stay, hidden.
  - The session's "Sign in to keep your review" line is removed.
  - The home card keeps its /review link, with a "Lifetime access" label.
  - The /progress line shows only for learners with access (the remembered answer, so it never appears late).
- **Test account:** docs/db-setup.md has the "Test accounts" SQL. It's a purchase one cent above the founder price, so it never takes a founder spot (as in rls.sql), with `provider_order_id` 'manual-test-access-…', plus a check query and the undo. Emails are compared case-insensitively. Verified: the test account's own session reads one active purchase (801), and the founder spots stay at 99.
- **e2e and the smoke test:**
  - review.spec.ts runs as a paid learner (it stops at once without access) and adds an offline-and-Retry step mid-session. A free-learner test checks the explanation, no card text in the page or any reply, and the browser's cards untouched.
  - The new pricing.spec.ts uses Playwright's fake clock: the open-page switch at the deadline, the visitor's zone, the static screen-reader sentence, and the banner (shown, not on /pricing, Dismiss by keyboard, 3 days, the last 48 hours), all with no hydration errors.
  - e2e/helpers.ts `doFullRun` (and the smoke test's copy) now waits for hydration before the first click. A click before hydration was lost, which timed out the progress spec.
  - test:prod-smoke: R0 first checks the test account has access; R4 expects the explanation; the new R4b checks a free learner in a fresh browser.
- **Pages:** the terms ("3. Lifetime Access") and refund pages state the deadline (31 December 2026, 23:59 Bangkok time, or earlier once the founder places are taken; the same for everyone; existing lifetime access kept). No subscription wording yet.

**Part B: plan only** (docs/plans/subscription.md):
- Dodo's subscription product, checkout, customer portal, events and payloads (with source URLs).
- The events we need and what each does.
- The data: a `subscriptions` table, and entitlement = lifetime OR active within the period plus a 7-day grace.
- The rules, the UI, the pages, and 6 rollout steps finishing by 20 December 2026.
- 5 open questions.
- **The subscription must ship before the founding offer ends.** At the deadline, or as soon as the spots run out, nothing can be bought until it exists.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (90), test:progress (140), test:progress-e2e (6 of 6, then `npm run build`), tsc and build (358/358).
- test:no-supabase-env, test:gating (on a fresh server: the countdown, the banner, the review lock and no card text without access), test:webhook (73, including a payment confirmed after the deadline still being granted), test:checkout (31), test:safe-next (7) and check:sql.

## Subscription step 1 (migration 0010), static pages again, the yearly comparison line (Prompt 77)

**Follow-up 1: pages static again.**
- **Cause:** in Prompt 76 the banner was a server component in the root layout that read the shared price (a 60 s cache), so every page took that cache's life and revalidated each minute on the server (ISR, not a client refresh).
- **Route table:**
  - Before Prompt 76 (built from the commit before it in a temporary worktree, now removed): only `/pricing` had "1m 5m"; `/`, `/lessons`, `/lessons/a1`, `/lessons/a1/greetings`, `/progress`, `/privacy`, `/refund`, `/terms` and `/review` were plain ○.
  - After Prompt 76: every page had "1m 5m".
  - Now: the same as before Prompt 76 (only `/pricing` 1m 5m), plus `/api/founder-offer` (ƒ). `/review` stays ◐ for its access gate from Prompt 76.
- **The fix:** the banner reads no data on the server.
  - It renders from fixed facts in lib/founder-constants.ts (the deadline, $8, $12) with no clock ("…until 31 December 2026").
  - An inline pre-paint script in the layout hides it at once after the deadline, when dismissed (3 days, except the last 48 hours), when the offer was found sold out within the last hour, or for a learner remembered to have access.
  - In the browser it adds the countdown and fetches the new `/api/founder-offer` (ƒ, decided per request, `s-maxage=60`, no cookies) in the background. "ended" hides it and is remembered; different prices correct the text.
  - components/founder-banner-slot.tsx is removed.
- **Tests:**
  - test:gating checks every prerendered route has no revalidate except `/pricing`, and every lesson route is static.
  - It also checks that `/api/founder-offer` is cacheable and agrees with the constants (so a price change in the database fails it).
  - pricing.spec.ts adds a test where the offer ended early: hidden, and hidden before paint on the next page.

**Follow-up 2:** "From 1 January: $12 per year." under the founder price on the pricing card and paywall (PriceRow, from `standard_price_cents`) and in the banner, shown only while the founder offer is live. The pricing placeholder got a matching line.

**Step 1 of docs/plans/subscription.md** (supabase/migrations/0010_subscriptions.sql):
- `subscriptions`: provider ids (unique), status (active, past_due, on_hold, cancelled, expired, refunded, disputed), `current_period_end`, `cancel_at_period_end`, `cancelled_at` (required when cancelled).
- `subscription_payments`: `provider_payment_id` (unique), `charge_type` new or renewal, status, amount, `refunded_at`.
- Both have RLS forced. Learners read their own rows. service_role (the webhook, which bypasses RLS) has select, insert and update, with no delete; anon has nothing.
- `has_access(p_product, p_now)`: security invoker, empty search_path, authenticated only. It's true for an active lifetime purchase, an active or past_due subscription until `current_period_end` + 7 days, or one cancelled at the period end until `current_period_end`.
- Also: the rollback, rollback_all (0001 to 0010), db-setup.md (steps and the has_0010 check), and the plan's status and decisions.
- **rls.sql** adds user D, with one subscription changed between groups and `has_access` called as D at injected times:
  - active and past_due inside and outside the 7-day grace; on_hold; cancelled at the period end before and after it; cancelled at once; refunded, disputed and expired;
  - a refunded plus an active duplicate; another product; user B's lifetime access years later;
  - D's own reads and refused writes; B and anon reading nothing; service_role's insert, renew, unique id, payment and refund, with delete refused; the `cancelled_at` check; the cascade on account deletion.
- **Real Postgres run:** with Supabase's auth schema and roles stood in, 0001 to 0010, each run twice, then rls.sql (402 PASS notices, nothing left behind) pass in PGlite (real Postgres, WebAssembly, in the scratchpad, not a project dependency).
  - It found a real bug: since 0009 made `founder_ends_at` not null, re-running 0005 failed, because its `insert … on conflict do nothing` builds the row first. 0005's seed now inserts only when the row is missing.
  - Everything also passes check:sql and the libpg_query parse.

**Decisions recorded** (docs/plans/subscription.md, section 8):
- Payloads confirmed from Dodo's test mode, with the owner's dashboard steps.
- A 7-day grace; cancel at period end only; $12 shown like $8, with "plus tax where applicable" if Dodo adds tax; ship by 20 December.
- Payload capture: lib/payments/capture.ts. After the signature check, the webhook route logs the verified body as `[payments:capture] …` (one line, 20 KB at most), only when `PAYMENTS_CAPTURE_PAYLOADS=on` AND the key is `dodo_test_…`.
- test:webhook (81) covers the flag, a live key, a bad signature, trimming, and a verified test payload.

**SQL for the owner:** 0010, then rls.sql, then the Security Advisor (docs/db-setup.md). Not needed for the app yet: nothing reads 0010 before step 3.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (90), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build (359/359).
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (81), test:checkout (31), test:safe-next (7) and check:sql (26 sources).

## Subscription step 2 (webhooks, migration 0011), test:sql, shape-only payload logging (Prompt 78)

**test:sql** (new; PGlite 0.6.0, a dev dependency the owner asked for): Postgres in WebAssembly with Supabase stand-ins (roles, auth.users, auth.uid()). It applies 0001 to 0011 in order, twice, runs supabase/tests/rls.sql (406 PASS checks, nothing left in auth.users), then rollback_all.sql, checks no table is left, and applies every migration again. It fails on any error, and check:sql now runs it.

**Payload logging** (lib/payments/capture.ts): only server configuration turns it on (`PAYMENTS_CAPTURE_PAYLOADS=on` AND a `dodo_test_` key), after the signature check; nothing in a payload can. It logs only the shape: the event type, ids, status-like values, and every other field's name and type. Emails, names, phones, addresses, card holder, tax ids and free text are `[masked]`. Tested (5.11). The plan says it's removed once the payloads are confirmed, in step 3 at the latest.

**Step 2** (docs/plans/subscription.md, "As built"):
- Payload shapes confirmed from Dodo's 13 "Send example" payloads (dodopayments.txt, git-ignored; committed with emails replaced as scripts/fixtures/dodo-webhook-examples.json).
- 0011: `subscriptions.last_event_at`, and the unmatched-event checks accept subscription events. It has a rollback, and rls.sql has 0011 checks.
- lib/payments/dodo.ts: the 7 subscription events, subscription charges (payment.succeeded with a subscription_id), dispute.won and dispute.lost; payment.failed is logged only.
- lib/payments/webhook.ts:
  - subscriptions are upserted (product checked against `PAYMENTS_YEARLY_PRODUCT_ID`, user from the signed metadata, else the email);
  - older events never undo newer ones, and refunded or disputed are sticky;
  - payments are recorded once, new then renewal, and retried if the subscription isn't known yet;
  - refunds and disputes of a subscription charge are matched through subscription_payments;
  - dispute.won restores access; a refund that arrived first is honoured.
- lib/payments/types.ts and config.ts; pricing-source.ts treats "restored" as price-changing.
- The five decisions are unchanged.
- The owner's Dodo test product (pdt_0NsnLuCUBOY030rpuYJ9l) and its settings are recorded in the plan.
- docs/db-setup.md: the 0011 steps and a has_0011 check.

**Test fix:** lib/progress-import.test.ts and lib/progress-local.test.ts: two tests failed because the date passed the fake clock's fixed start (25 November 2026). The signed-out store stamps practice with the real Date, so the fake server refused it as future_time. Those two tests now pin Date to the fake clock (node:test mock timers). The app code is unchanged.

**SQL for the owner:** 0011, then rls.sql, then the Security Advisor.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (90), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build.
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (126), test:checkout (31), test:safe-next (7), check:sql and test:sql.

## Subscription step 3 (entitlement over time), the payload capture removed (Prompt 79)

**One helper:** `hasActiveEntitlement(userId, product)` in lib/purchases.ts is the only access check.
- It calls `has_access()` (0010) with the session's own client, through `checkAccess` in lib/entitlement.ts, and sends no time (the database clock decides).
- It's cached once per request and product (React `cache()`), and fails closed.
- The old purchases-only check (`hasActivePurchase`) is gone.
- Call sites:
  - Changed: app/actions/review.ts and app/actions/review-text.ts (they used the old check directly); scripts/check-review-db.ts.
  - Now through has_access, unchanged in shape: lib/auth.ts (lesson gating, the paywall and sign-in panel), app/pricing/page.tsx, app/review/page.tsx, app/practice/page.tsx (only its comment changed), app/actions/access.ts (the banner), app/actions/checkout.ts (the "already has access" check and the poll), app/checkout/success/page.tsx.
  - /api/founder-offer stays shared and makes no access call.
- The streaming slots are unchanged.

**Time cases** (injected clock):
- supabase/tests/access-over-time.sql (in test:sql, 47 checks): lifetime only; active; renewed; past_due inside and after the 7-day grace (exact boundaries); on_hold; back after paying; cancelled at the period end, before, at and after it; expired; refunded; disputed, won, then lost; lifetime plus a subscription; two subscriptions. Progress and review cards are kept throughout.
- lib/access-over-time.test.ts (in test:sql): the app's `checkAccess` against the real `has_access()` in PGlite. When access lapses, the review loses paid cards, their text and paid writes at once, the stored cards stay, and renewal brings them back.
- lib/access.test.ts (in test:checkout): `checkAccess` fails closed and sends only the product; the call sites are exactly the list above; nothing else reads purchases or subscriptions for access; the request cache; no access call without a session user.
- scripts/sql-harness.mjs: the shared PGlite setup.

**UI:** the /progress due line re-renders when a server answer changes the remembered access (lib/review-access.ts, `onAccessChange`).

**Capture removed:**
- lib/payments/capture.ts and the route's env check are gone. Test 5.11 now checks it's gone and that a verified test-mode payload is never logged, even with the old flag set.
- The plan says so (rollout steps 3 and 6, setup step 4).

**.gitignore:** the file in the project root is named `dodopayments.txt`, not `dodo-payloads.txt`. Both names are ignored (`git check-ignore` confirms).

**Test fix:** lib/review-text.test.ts's wiring check now expects the new helper.

**SQL for the owner:** none.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (90), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build.
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (117), test:checkout (33), test:safe-next (7).
- check:sql and test:sql (11 migrations twice, rls.sql 406, access-over-time.sql 48, the app-side time test 8).

## Subscription step 4 (the switch and subscription checkout), failing safely on an access error (Prompt 80)

**Failing safely:** `hasActiveEntitlement` (lib/purchases.ts) answers "yes", "no" or "unknown" (any error; lib/entitlement.ts `checkAccess`).
- Checkout refuses on unknown, before reading the price: "We couldn't confirm your access. Please try again in a minute."
- Lessons (lib/auth.ts, components/lesson-body.tsx), /review, the /practice locks and the pricing slot show "Couldn't check your access" with Retry (components/access-unknown.tsx), never the paywall or paid content.
- The banner stays hidden on unknown and doesn't remember it (`accessHidesBanner`).
- The review actions answer "unavailable". **Bug fixed:** `once()` in lib/review-sync.ts turned a failed check into "no access", which rejected entries as no_access and dropped them from the outbox. The card-text action answers "unavailable" too.

**The switch** (lib/pricing-offer.ts), decided per request:
- The offers: "founder" while spots remain and before the deadline; then "yearly" when `PAYMENTS_YEARLY_PRODUCT_ID` is set and `subscription_price_cents` is valid; otherwise "ended" ("New plan coming soon").
- The founder offer carries the yearly terms, and `offerPhase` and `OfferSwitch` switch an open page at the deadline.
- After the switch:
  - The pricing card: "Yearly Access", "$12 a year · plus tax where applicable", the renewal terms, Daily review in the list, and "Subscribe for $12 a year" with "Renews automatically at $12 a year until you cancel."
  - The paywall, sign-in panel, pricing header and FAQ, /review lock and /practice lock labels match.
  - The countdown, banner and "From 1 January" line are gone; /api/founder-offer says "ended".

**Tax:** the checkout code never sets tax; Dodo adds it unless the product's price is tax-inclusive. `TAX_ADDED_AT_CHECKOUT` is true, so "plus tax where applicable" shows next to $12. The owner confirms the product setting.

**Subscription checkout:**
- lib/payments/dodo.ts: the yearly product with no amount (its own price), and the same signed metadata, return URL and email. `getProductPrice` reads GET /products/{id}; `parseProductPrice`.
- `runCheckout` refuses: the founder price after the switch; the yearly plan before it; "coming soon" with no product; a page price different from `subscription_price_cents`; a provider product whose price, currency or yearly interval differs, can't be read, or whose check fails.
- The action also refuses unknown access and existing access, with wording that names it.
- `getActivePricing` now uses the same `loadPricing` as the shared price. It selects `*` so it works before 0012.

**0012** (`pricing_settings.subscription_price_cents`, 1200): its rollback, rollback_all, rls.sql checks (1200 for lessons, anon reads but can't write, 0 refused) and the db-setup steps.

**Wording** (lib/access-wording.ts, `getAccessDetails`):
- Lifetime holders: "You have lifetime access!".
- Subscribers: "Your access renews on <date>", "Your access ends on <date>", or "Payment problem: update your card" (links to /progress).
- Used on the pricing slot, checkout's refusal and the success page. The poller's line is neutral.

**Tests:**
- lib/subscription-switch.test.ts (new, test:checkout): the switch at the deadline and when the spots run out first, an open page crossing it, missing env, before 0012, $8 refused after, $12/year charged, the price-changed paths, the founder checkout never asking the provider, the banner on unknown, and the wording for each status.
- lib/access.test.ts: the three answers, and every gate handling unknown first.
- lib/review-text.test.ts: a failed check fails the sync and the read.
- lib/pricing-cache.test.ts: the yearly price read.
- test:webhook 5d: Dodo's yearly and founder payloads, the product price read, and refusal without the env.
- e2e/pricing.spec.ts: the deadline test asserts the yearly or coming-soon branch, whichever the page declares (`data-switches-to`). The e2e build sets a placeholder `PAYMENTS_YEARLY_PRODUCT_ID`, but until 0012 runs it takes the coming-soon branch.

**SQL for the owner:** 0012, then rls.sql. Run 0012 before relying on the yearly plan; until then the site shows "coming soon" after the switch.

**Left for step 5:** the home page's "Lifetime access" label, the pricing metadata description and refund FAQ, and the terms, refund and privacy pages.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (91), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build.
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (128), test:checkout (59), test:safe-next (7).
- check:sql and test:sql (12 migrations twice, rls.sql 410, access-over-time.sql 48, the app-side time test 8).

## Subscription step 5 (Manage subscription and the pages), step 4 leftovers (Prompt 81)

**Tax (owner's decision):** the $8 lifetime price keeps no tax note; the $12 yearly price keeps "plus tax where applicable". No change was needed.

**"Your access" box** (components/access-box.tsx, `accessBox` in lib/access-wording.ts), at the top of /progress in its own Suspense slot. /progress is now ◐; the dashboard is unchanged.
- Lifetime: "Lifetime access", with no button.
- Subscription: "Yearly access: renews on <date>", "Yearly access: ends on <date>" (cancelled at the period end), or "Payment problem: update your card by <grace end>" (past_due; period end + 7 days), each with Manage subscription.
- No access: nothing. Unknown: "Couldn't check your access" with Retry.
- The step 4 "Payment problem" links now go to /progress#your-access.

**Manage subscription** (app/actions/subscription.ts, lib/portal.ts, `createPortalSession` in lib/payments/dodo.ts, `readOwnSubscriptions` in lib/purchases.ts):
- The action takes no input. The customer id comes from the learner's own subscription rows (session client, RLS).
- The portal session uses `send_email` false and `return_url` /progress. The link must be https.
- It's rate-limited to 5 per learner per 10 minutes, at least 3 s apart, in memory per instance.
- Any failure gives "Couldn't open subscription settings. Please try again."
- Logs carry error codes only.

**Pages:**
- Home: "Included with paid access".
- Pricing: the description and FAQ cover both phases; the refund FAQ matches the policy.
- llms.txt: both plans, the yearly plan from 1 January 2027, and no price numbers.
- Terms: section 4 "Yearly Subscription" (the later sections renumbered) and the cancellation note in section 7.
- Refund: "Yearly Subscription Payments", and a refund ending a subscription at once.
- Privacy: the subscription status, period end, and Dodo's customer and subscription ids; Dodo's receipts, renewal emails and portal.
- "Last updated: 27 November 2026" on all three.

**For a lawyer's eye:**
- Terms section 4: "A change to the subscription price applies only to new subscriptions."
- Terms section 4: the 7-day grace and "your access pauses until the payment is made".
- Refund policy: "Yearly subscription payments, the first one and each renewal, are final and non-refundable once access is unlocked" (consumer withdrawal rights for digital content and subscriptions differ by country).
- Refund policy: "a refunded payment ends that subscription's access at once, even if part of the paid year is left".
- Terms and privacy: that the Merchant of Record's emails carry a cancel link and send renewal reminders. These are Dodo's behaviour; confirm in step 6.
- Auto-renewal disclosure rules (some places require specific consent or reminder wording).

**Tests:**
- lib/manage-subscription.test.ts (new, test:checkout): the box for lifetime, active, cancelled at the period end, past_due, none, unknown and unreadable rows; the portal action (own customer id only, which customer, no subscription or no id, read, provider and link errors, signed out, the rate limit); the page texts.
- lib/access.test.ts: `getAccessDetails` callers now include the box.
- test:webhook 5e: the Dodo portal request (path, encoded id, key, `send_email`, `return_url`) and its failures.
- e2e/progress.spec.ts: the test account (lifetime) sees "Lifetime access" and no Manage subscription button.
- e2e/review.spec.ts: the home label's new text.

**SQL or steps for the owner:** none.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (91), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build.
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (132), test:checkout (79), test:safe-next (7).
- check:sql and test:sql (unchanged: 12 migrations, rls.sql 410, access-over-time.sql 48, 8).

## Subscription step 6: the test-mode run on a Vercel Preview, and the live checklist (Prompt 82)

**Owner's decisions:** "A change to the subscription price applies only to new subscriptions." stays; no lawyer review for now; no other wording changes.

**The override** (lib/test-switch.ts): `PAYMENTS_TEST_SWITCH=after` forces "after the switch" (yearly only).
- It's honoured only with a `dodo_test_` `PAYMENTS_API_KEY` and a `VERCEL_ENV` other than `production`.
- It's applied by the server's two price reads (lib/shared-pricing.ts, `getActivePricing`) through `forceAfterSwitch` in `PricingInput`. So pages, checkout and /api/founder-offer never offer or charge the founder price on the preview.
- lib/test-switch.test.ts (test:checkout) checks:
  - it never turns on in Production, with a live key, with no key, or with another value;
  - $8 is refused and $12 charged while it's on;
  - only those two reads apply it, from `process.env`, and no browser code imports it.

**The preview test:** `npm run test:subscription-preview -- <phase>` (scripts/test-subscription-preview.mjs, e2e/subscription-preview.spec.ts, playwright.preview.config.ts).
- The runner refuses to start unless the URL is an https `*.vercel.app`, the account isn't the lifetime one, and the preview's /api/founder-offer says the founding offer is off. For past-due, `DODO_TEST_API_KEY` must start with `dodo_test_`.
- The phases: subscribe, cancel, refund, past-due, on-hold.
- Automated: the pages, the account's own rows through its own session (RLS), `has_access()` including its clock, and the TEST API `PATCH next_billing_date`.
- Manual (the terminal says what to do and waits): the card form (autofilled if Dodo uses standard fields), the portal cancel, the dashboard refund, and one Inspector Resume.
- The main Playwright config ignores the new spec.
- The setup clicks, expected results and clean-up list are in docs/plans/subscription.md section 10.

**Clean-up SQL:** supabase/cleanup/subscription-preview-test.sql removes only the second test account's subscriptions and payments (`gmailprogresstest+subscription@gmail.com`). test:sql now seeds two accounts and proves it leaves the lifetime account and the progress alone.

**Going live:** docs/plans/subscription.md section 11.
- `npm run check:live-subscription` (scripts/check-live-subscription.mjs, checks in scripts/live-subscription-checks.mjs, tested by scripts/live-subscription-checks.test.mjs in test:checkout) is GET-only.
- It reads the live product's price, currency, yearly interval, 20-year period, trial and tax setting, plus the public `subscription_price_cents`.
- It refuses a test key and prints PASS or FAIL. The grace, cancellation and email settings are marked "check by hand".
- It wasn't run here (no live key on this machine).

**SQL or steps for the owner:** section 10 (setup, then the five phases, then the clean-up); section 11 when going live.

**Checks:** all pass.
- validate:content, test:content, test:checker (36), test:review (91), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build.
  - The first test:progress-e2e run failed once in review.spec.ts: 0 of 10 review cards had synced to Supabase within 20 s. The re-run passed 7 of 7. Nothing in this prompt touches the review sync.
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (132), test:checkout (92), test:safe-next (7).
- check:sql and test:sql (12 migrations, rls.sql 410, access-over-time.sql 48, the clean-up, 8).

## Fix from the preview test: no grace after a cancellation (Prompt 83)

**Cause (confirmed):** after "Cancel at next billing date", Dodo keeps the subscription `active` with `cancel_at_next_billing_date` true until the period ends. 0010's `has_access()` gave every `active` or `past_due` subscription the 7-day grace, so access ran 7 days past a cancelled year. The cancel phase caught it at e2e/subscription-preview.spec.ts:200.

**Fix:** supabase/migrations/0013_cancel_no_grace.sql replaces `has_access()`.
- Set to cancel (`cancel_at_period_end`), whatever the status (`active`, `past_due` or `cancelled`): access until `current_period_end` exactly.
- Not set to cancel: `active` or `past_due` keep the 7-day grace (failed renewals).
- Grants are unchanged. There's a rollback (supabase/rollback/0013_cancel_no_grace.sql), and rollback_all mentions it.

**rls.sql** (now needs 0001 to 0013; it checks that 0013 is in):
- active and set to cancel: a day before the period end, a day after and 6 days after;
- past_due and set to cancel: before and after;
- resuming (the flag cleared): the grace is back at 6 days, gone at 8.

access-over-time.sql gained the same case in Dodo's own order (active with the flag): 51 checks.

**Webhook:** `subscription.updated` already sets `cancel_at_period_end` from `cancel_at_next_billing_date`, and clears it when the learner resumes. test:webhook now covers resume, then cancel again.

**Display:** `describeAccess` (lib/access-wording.ts) and the portal's `pickCustomerId` (lib/portal.ts) follow the same rule, so /progress shows "Yearly access: ends on <date>" for an active subscription set to cancel (tested for active, past_due and cancelled).

**Preview test:** the cancel phase is re-runnable. If the subscription is already set to cancel, it skips the portal and only checks.

**SQL for the owner, in order:** 0013, then rls.sql.

**Checks:** all pass: test:sql and check:sql (13 migrations twice, rls.sql 417, access-over-time.sql 51, the clean-up, 8), test:webhook (134), test:checkout (93), tsc and build.

## Fixes from the preview test: immediate cancels, final refunds, cancelling in Dodo after a refund (Prompt 84)

**The second test account now** (read through its own session, RLS):
- `sub_0Nss69ljwgEeTx1pucrzA` is `refunded`, `cancel_at_period_end` false, `cancelled_at` null.
- Its one payment (1200, "new") is `refunded`.
- `has_access()` is false.
- The refunded status held when Dodo's immediate `subscription.cancelled` arrived, so the account never got access back, and no correction is needed.

**Fixes** (lib/payments/webhook.ts, lib/payments/dodo.ts, lib/payments/types.ts, the webhook route):
- **`subscription.cancelled`** is decided from the event, never from the stored flag.
  - Period end: `cancel_at_next_billing_date` is true, or `cancelled_at` is within a day of the period end. Access runs to `current_period_end`.
  - Otherwise it's immediate: access ends at `cancelled_at`, and `cancel_at_period_end` is cleared.
  - The "clearly before the period end" test applies only when Dodo's flag is false. A cancellation flagged for the period end always keeps the paid year, as the terms promise.
- **Final states:** a refunded or disputed subscription takes nothing from later subscription events; they only note their time (the 0011 ordering still applies). Only `dispute.won` restores it.
- **`dispute.lost`** is parsed now (`order_dispute_lost`). It marks the payment and the subscription disputed if they weren't.
- **Cancelling in Dodo:**
  - On a refund or a lost dispute of a subscription payment, the webhook writes a pending row in `provider_cancellations`.
  - After the 200 (Next's `after()`), it calls `PATCH /subscriptions/{id}` with status `cancelled`.
  - It's idempotent: one row per subscription, and nothing is sent once it's done. "Already cancelled or expired" counts as done.
  - A failure records `attempts` and a short `last_error`. A resent refund retries, and Dodo's own `subscription.cancelled` or `expired` marks it done.
  - docs/payments-recovery.md section 6 has the manual step.
- **0014** (`provider_cancellations`): RLS forced, the service role can select, insert and update (no delete), learners and anon get nothing, and rows cascade with their subscription.
  - There's a rollback, and rollback_all drops the table.
  - rls.sql (needs 0001 to 0014) adds the grants, writes, duplicate and reason checks, and the cascade.
- **check:sql:** it scans docs/db-setup.md's SQL blocks again. The file now has CRLF line endings, which the pattern missed: 28 sources were scanned instead of 36.

**Tests:**
- test:webhook 5f: an immediate cancel clears the flag; a period-end cancel by the flag or by time; refund then cancelled, updated, active and expired all leave it refunded; a resent refund doesn't cancel again; a failed cancel is recorded, the reply is unchanged, and the next delivery retries; Dodo's cancelled marks it done; with `defer`, the cancel runs after the reply; dispute lost then cancelled; dispute lost out of order; dispute won doesn't cancel in Dodo; Dodo's PATCH, "already" and error code.
- access-over-time.sql L8 checks `has_access()` for each state: immediate cancel, period-end cancel before and after, refunded with or without the flag, disputed with the flag, dispute won.

**Live key:** it must be allowed to update subscriptions (`PATCH /subscriptions/{id}`), not only to create checkouts and read products.

**SQL for the owner, in order:** 0014, then rls.sql.

**Checks:** all pass.
- test:sql and check:sql (36 sources, 14 migrations twice, rls.sql 427, access-over-time.sql 58, the clean-up, 8).
- test:webhook (155), test:checkout (93), test:gating (on a fresh server), tsc and build.

## Reading section plan (Prompt 85), plan only

docs/plans/reading.md (new). It records the owner's decisions (30 original texts, 6 French questions each, lengths by level, the free/premium split, no contested topics) and recommends:
- **Format:**
  - content/reading/<level>/<slug>.mdx, loaded through lib/lessons.ts's parser.
  - Frontmatter: `id` (`reading-…`), `title`, `description`, `level`, `order`, `textType`, `topic`, `access`, `words` (checked against lib/word-count.ts), and the 6 `exercises`.
  - Question ids `<id>-ex001` to `-ex006`, which `apply_progress` already accepts, so no migration.
  - Readings in the progress index with `kind: "reading"`.
- **Questions:** no new type: `multiple-choice` (QCM, Vrai / Faux / On ne sait pas, "which sentence shows…") and `fill-in` (*relevez*, short facts). There's an optional `paragraph` and a verbatim `evidence` field; the explanations are in French.
- **Access:** per text, through an access-proof loader and a request-time gate like gated lessons. Signed out, no, unknown and yes are each handled as elsewhere. Premium text never reaches the browser or a public file (a build-output scan). Free texts need no account.
- **Pages:** /reading by level, the text page, and the links, SEO and sitemap.
- **Progress:** synced like lessons; a /progress section; no Daily review in v1.
- **Checks:** length within ±15%, 6 questions, French prompts, ids, the exact free counts, an allowed-topic list and a banned-keyword report.
- **Quality:** vocabulary coverage, check:structures at the end of the level, and evidence in the text; B1 to C2 go to native-speaker review.
- **Rollout:** 4 steps.
- **Open questions:** 5.

Checks: validate:content and build pass (no code or content changed).

## Reading step 1: format, validation and gating (Prompt 86)

**The owner's answers**, recorded in docs/plans/reading.md section 9:
- French on reading pages (sign-in, paywall and payment stay English).
- Free = the first texts by order: A1 1–4, A2 1–4, B1 1–2, B2 1–2.
- A glossary of at most 8 words.
- A "Reading" header link, with a small-screen header redesign in step 4. The name is in `READING_SECTION_NAME` (lib/reading-name.ts).
- A1 and A2 texts join the review list without blocking launch.

The reading conventions are now in CLAUDE.md, and section 10 of the plan describes step 1 as built.

**Format and loader** (lib/reading.ts):
- `content/reading/<level>/<slug>.mdx` (none yet).
- Frontmatter: `id` (`reading-<level>-…`), `title`, `description`, `level`, `order`, `textType`, `topic`, `access`, `words`, 6 `exercises` (with `paragraph` and `evidence`), and `glossary`.
- `listReadings()` and `getReadingMeta()` return metadata only. `loadReadingFull(access)` needs a `ReadingAccess`.
- lib/lessons.ts now exports `parseExercises`, so questions use the lesson exercise rules.

**Validation** (scripts/validate-reading.ts, run by validate:content):
- folders and a body of paragraphs only;
- ids unique site-wide and never a lesson's; published ids permanent (lib/generated/reading-published-ids.json, `npm run build:reading-ids`);
- `words` equals the count, within ±15% of the target;
- exactly 6 questions with the mix; Vrai / Faux options fixed;
- French prompts (fixed instructions), explanations naming the paragraph, and an English-word check;
- evidence word for word in its paragraph;
- glossary at most 8;
- access by order;
- the allowed topics, and a banned-topic word list that fails the build.

**The in-between state:**
- `EXPECTED_READING_TOTALS` is 0/0 now; step 2 sets 15/90 and step 3 30/180.
- `COMPLETE_READING_LEVELS` is empty now; step 2 adds A1, A2 and B1, step 3 adds every level.
- An unlisted level may have fewer than 5 texts, never more, with access already by order.
- Readings count against the per-user database caps.

**Progress:**
- lib/generated/progress-index.json gains a `readingTotals` key (0/0), and the readings themselves after the lessons with `kind: "reading"`. Lesson totals are unchanged; the site and fixture index files were regenerated.
- The progress action accepts a reading's run and question results through the existing id checks (lib/progress-validate.ts types updated). An unknown reading (`unknown_id`) and another text's question (`wrong_lesson`) are rejected. No migration.

**Gating:**
- lib/reading-gate.ts decides per text and is the only creator of `ReadingAccess`:
  - a free text is granted without reading the session;
  - a premium text gives signed-out (no access check), unpaid, unknown (also when the check throws; never the paywall) or granted.
- lib/reading-access.ts (server-only) runs it with `getCurrentUser()` and `hasActiveEntitlement`, and is the only caller of `loadReadingFull`. lib/access.test.ts lists it as a call site.

**The proof:**
- scripts/reading-imports.test.ts: no client module reaches the loader, the gate or the access check (a planted import is found); only lib/reading.ts names content/reading; only lib/reading-access.ts loads full texts; only the gate creates the proof.
- scripts/reading-bundle.test.ts scans .next/static, public/ and every prerendered page for premium sentences, prompts and glossary words. It covers the site's premium texts (none yet) and the premium fixture (21 needles), and the detector is tested on a planted leak. Glossary words that are already free lesson vocabulary count as public.
- The import-graph and leak-scan helpers moved out of the review tests into scripts/import-graph.ts and scripts/leak-scan.ts, so both sections share them. The review tests are unchanged in what they check and still pass.

**Tests:**
- `npm run test:reading` (27 tests, run by test:content): scripts/reading.test.ts, reading-imports.test.ts and reading-bundle.test.ts.
- Two fixtures in scripts/fixtures/reading: "Un message de Léa" (free, A1 order 1, 142 words) and "La piscine du quartier" (premium, A1 order 5, 146 words).
- No real texts and no pages or links yet. No SQL.

**Checks:** all pass.
- validate:content (0 reading texts), test:content (with test:reading 27), test:checker (36), test:review (91), test:progress (140), test:progress-e2e (7 of 7, then `npm run build`), tsc and build.
- test:no-supabase-env, test:gating (on a fresh server), test:webhook (155), test:checkout (93), test:safe-next (7).
- check:sql and test:sql (unchanged).

## Standing rules, then reading texts A1 to B1 (Prompt 87)

**CLAUDE.md:** a new "Working rules" section (no commits, no whole files printed, no self-review subagent, a progress-log entry per prompt, short replies; ask before prices, dates, policies or customer-facing wording; the SQL rules; numbered click steps; PowerShell scripts; the "content checks" and "full checks" sets). The reading conventions are unchanged.

**Texts:** 15 original texts in content/reading (A1, A2, B1, 5 each), 90 questions, 95 glossary words. Types per level: A1 message, notice, advert, email, story; A2 email, notice, advert, blog, story; B1 formal email, article, interview, story, informal email. Lengths: A1 159 to 169, A2 218 to 276, B1 351 to 397 words. Access by order (A1 and A2 1 to 4 free, B1 1 and 2 free). Details and quality checks: docs/reading-writing-log.md.

**What the checks made me change:**
- The coverage check (plan section 7) put the first A1 drafts at 7 to 15% words outside A1 vocab, so A1 was rewritten (now 0 to 1.8%) and A2 tightened (1.4 to 2.4%, plus cognates).
- The structures rules flagged five B2 structures in A2 and B1 texts; each was rephrased.
- The premium-leak scan flagged two glossary words that are public elsewhere: *la librairie* (A1 vocab, so it left the glossary) and *au cas où* (a B2 lesson's public description, so the B1 story now ends "On ne sait jamais."). Four more glossary words already taught at or below their level were removed. Glossary ids were renumbered and lib/generated/reading-published-ids.json regenerated from scratch before any commit, so no published id was retired.
- No banned-topic or English-word hits from the validator.

**Code and data:**
- scripts/validate-content.ts: `EXPECTED_READING_TOTALS` 15 texts and 90 questions; `COMPLETE_READING_LEVELS` A1, A2, B1.
- lib/generated/reading-published-ids.json and lib/generated/progress-index.json regenerated (15 readings with `kind: "reading"`; lesson totals unchanged).
- scripts/reading.test.ts: the step-1 test "the site has no reading texts yet" now checks 15 texts, 5 per level in order, free by order.
- lib/progress-local.test.ts: the unit-names test builds its lesson list from the index and now skips `kind: "reading"` entries (they have no unit). App code doesn't read that index for units.

**Review:** docs/review-needed.md lists the 15 titles under "Reading texts (Prompt 87)", plus one cultural detail (no school on Wednesday afternoon).

**Checks:** all pass. validate:content (15 texts, 90 questions, no warnings), build, test:content (with test:reading 27, the leak scan covering 180 site needles from 5 premium texts), test:progress (140), tsc.

## Reading texts B2 to C2 (Prompt 88)

**Texts:** 15 original texts in content/reading (B2, C1, C2, 5 each), 90 questions, 110 glossary words; every level now has its 5 texts (30 texts, 180 questions in all). Types per level: article, opinion piece, letter, interview, story. Lengths: B2 494 to 573, C1 635 to 741, C2 796 to 878 words. B2 texts 1 and 2 are free; the rest are premium. Details and checks: docs/reading-writing-log.md, "Step 3".

**What the checks made me change:**
- First drafts were short at every level (5 of 15 under the minimum); all were lengthened so that length rises from text 1 to 5.
- Seven glossary words were already course vocabulary at or below the level, and three glossary phrases appear in public lesson descriptions (the premium leak scan failed on them); those entries were removed and two phrases reworded. Glossary ids were renumbered before commit, and lib/generated/reading-published-ids.json was regenerated from the committed step-2 file, so no published id was retired.
- One B2 interview question repeated the B1 interview's wording; reworded.
- No banned-topic, English-word or structure hits.

**Code and data:** `EXPECTED_READING_TOTALS` 30 and 180, `COMPLETE_READING_LEVELS` every level (scripts/validate-content.ts); published ids and the progress index regenerated; scripts/reading.test.ts now expects 30 texts, 5 per level. validate:content warns that exercises are at 4,800 of the 6,000 per-user cap (80%), as the plan predicted.

**Review:** docs/review-needed.md lists the 15 titles and seven hedged claims; docs/reviewer-brief.md has a new "Reading texts" section (plan step 3); docs/review/reading-b1-c2.txt bundles the B1 to C2 texts.

**Checks:** all pass. validate:content (30 texts, 180 questions), build, test:content (with test:reading 27; the leak scan covers 796 needles from 18 premium texts), test:progress (140), tsc.

## Reading step 4: pages, header menu, links and a real-browser test (Prompt 89)

**Pages:**
- /reading (app/reading/page.tsx, components/reading-list.tsx): by level, each text with its title, French type (*Courriel*, *Article*…), length, "Gratuit" or a lock, and the best score read in the browser. The list is static; only the 18 premium locks stream, each in a slot of fixed size.
- /reading/[level]/[slug] (components/reading-body.tsx): numbered paragraphs (§1…), the glossary ("Vocabulaire"), then the 6 questions in the existing player. Free texts are prerendered whole; premium texts are a static shell (title, description, level, type, length) with the body in `<Suspense>` behind lib/reading-access.ts: sign-in panel, paywall, "Couldn't check your access", or the text. A "Texte suivant" link.
- The player (components/exercise-player.tsx) has a `lang="fr"` mode: French buttons and feedback (*Vérifier*, *Bonne réponse !*, *Question suivante*…) and a "Voir le §N" link that scrolls to the paragraph and moves focus there. Lessons are unchanged. Scores save and sync through the same store (reading ids are already in the progress index).

**Header:** components/site-nav.tsx. From md up, the links in a row (Lessons → /pricing, Progress, Reading, Pricing, as before plus Reading). Below md, a 44 px menu button opens them in a panel over the page (no layout shift): aria-expanded and aria-controls, Esc closes and returns focus, a click outside or any navigation closes it. The account button stays visible at every size.

**Links:** a Reading card on the home page (the grid is now 2 columns on small screens, 4 on large); a Reading section on /progress (components/reading-progress.tsx: per level, texts done and best scores, and the next text; no `<details>`, so the existing /progress test is unaffected); a Reading block on /practice. The lock on /practice moved to components/access-lock.tsx and is shared with /reading (lib/access.test.ts updated: same single access check per request).

**SEO:** free text pages are indexable with their text, premium pages with the shell only; /reading and all 30 texts are in the sitemap; one llms.txt line (no prices).

**Tests:**
- e2e/reading.spec.ts (in test:progress-e2e): a signed-out visitor reads and answers a free A1 text, "Voir le §1" moves focus to §1, the score survives a refresh and shows on /reading; a premium C1 text shows the sign-in panel and none of its text, and /reading shows its lock; the test account (lifetime) reads a premium C1 text and its run reaches Supabase; the menu at 375 px (opens, Esc, keyboard, closes on navigation, header height unchanged); /reading's JavaScript is 904 KB, 253 KB gzipped, in 18 files.
- test:gating: premium reading pages in HTML, RSC, prefetch and segment prefetch carry no text and show the sign-in panel; free texts return their full text; /reading carries no premium text and has the Progress link.
- scripts/reading-bundle.test.ts: a premium glossary word that also appears in a free text (*le trajet*, *une partie*) counts as public.

**An intermittent failure, not from this prompt:** review.spec.ts's paid-learner test sometimes finds 0 or 4 review cards in Supabase instead of 10 after the offline-and-Retry step. It failed twice on the committed Prompt 87 code with none of this work, and passed on the final full run. Worth a look in the review outbox's retry after an aborted sync.

**Checks:** all pass. validate:content, test:content and test:reading (27), test:checker (36), test:review (91), test:progress (140), test:progress-e2e (12 of 12, then npm run build), tsc, build, test:no-supabase-env, test:gating (on a fresh server, stopped afterwards), test:webhook, test:checkout (93), test:safe-next (7), check:sql and test:sql (unchanged).

## Page size, review sync after offline, progress v2 plan (Prompt 90)

**/reading JavaScript (Part A.1):** /reading wasn't heavier than other pages. Measured the same way (everything loaded until network idle, flag-on build), every page was about 253 KB gzipped: /reading 904 KB (253 KB gz), /lessons 910 KB (254 KB), /review 892 KB (249 KB). The 84 KB figure in Prompts 62 and 66 used a different method. The shared cost was the Supabase client (254 KB, 67 KB gz), loaded on every page by the header's sign-in button.
- components/auth-button.tsx: loads the Supabase client only when the browser has a Supabase session cookie, or on Sign in or Sign out. With no cookie the header shows "Sign in" at once. If a cookie appears later (a sign-in in another tab), the client loads when the tab is shown again.
- lib/supabase-session-cookie.ts: `hasSessionCookie()` (any session cookie, expired or not, since an expired one may still be refreshed).
- lib/progress-store.ts: with sync on, the facade no longer loads its wiring chunk (the Supabase client and the actions) when there's no session cookie. It does locally what selecting "nobody" did (the synced copy is swept, the last user is cleared), and starts up fully if a cookie appears and the tab is shown again.
- After: /reading 651 KB (187 KB gz), a free or premium text page the same, /lessons 659 KB (188 KB gz), home 671 KB (193 KB gz), a lesson 677 KB (195 KB gz). No premium text in the client (test:reading and test:gating pass). What's left is mostly React and Next.js (about 120 KB gz) plus the /review and /progress code that Next.js prefetches for the header links (about 24 KB gz), not loaded by the page itself.
- e2e/reading.spec.ts: the size test now fails if a signed-out /reading loads the Supabase client or goes over 215 KB gzipped.

**Daily review after offline (Part A.2):** a real sync delay, not only test timing. Answers weren't lost: entries cut off mid-send stay in the outbox. But after a failed send the store waited on its backoff (30 s, doubling to 5 min), and new answers didn't trigger a send meanwhile. A failed read of the server's copy was also never retried, and Retry only reloaded the card text. In the test, the sync of the first four answers was cut off by the two reloads, failed offline, and the backoff ended after the 20 s check, so the test found 0 (or 4) of 10.
- lib/review-sync-store.ts: a failed server read is retried on the next read, at most every 5 s (`SNAPSHOT_RETRY_MS`). A successful read clears the backoff and sends at once. New `resume()`: send now, and re-read the server's copy if needed.
- lib/review-store.ts: `resume()` on the interface (a no-op for the browser-only store); the facade forwards it.
- components/review-session.tsx: calls `reviewStore.resume()` when a batch's card text has just loaded from the server (Retry included).
- Worst case, tab open: at once on the browser's online event, on returning to the tab, on Retry or the next batch, or within about 5 s of the next answer. Otherwise at the next backoff retry: 30 s after the first failure, at most 5 min after repeated failures (plus up to the 25 s action timeout). Tab closed: on the next visit to /review or /progress.
- Tests: lib/review-sync-store.test.ts (+4: back online without an event, `resume()`, the 5 s retry spacing, browser-only no-op). review.spec.ts passed 5 times in a row (about 16 s each, against 29 s or more when it failed), then again in the full run.

**Also fixed:** lib/progress-import.test.ts read component source with Windows line endings and failed on a checkout with git autocrlf (it failed on committed code too); it now normalizes them. lib/progress-session.test.ts: +2 tests (the cookie check, and no wiring without a cookie).

**Plan (Part B):** docs/plans/progress-v2.md. Main points:
- `lesson_progress` already holds most of decision 1; it gains `runs` (the attempt count) and, if approved, the C2 writing-task fields. Reading texts already use the same table.
- Per-question data feeds the server and three browser features: "Started, not finished", review deck additions and the import. In the browser they keep working from local detail. On a new device, only finished lessons count.
- Safe order: an additive migration with both entry kinds accepted, deploy, backfill (idempotent, with a count report), wait, then the drop in one guarded transaction run by the owner. Two prompts.
- Storage: a typical learner goes from about 70 KB to 5 KB, a heavy one from about 1.39 MB to 94 KB; 1,000 heavy learners from about 1.39 GB to 94 MB.

**Checks:** all pass. validate:content, test:content and test:reading (27), test:checker (36), test:review (95), test:progress (142), test:progress-e2e (12 of 12, then npm run build), tsc, build, test:no-supabase-env, test:gating (fresh server, stopped afterwards), test:webhook, test:checkout (93), test:safe-next (7), check:sql and test:sql.

## Progress v2 step 1 (Prompt 91)

**Owner's answers** (recorded in docs/plans/progress-v2.md, answers 5 to 10): last answer counts; never completed from answers alone; writing tasks keep their table; step 2 deletes the rows (CSV first) and keeps the empty table; wait 14 days; per-device "started" accepted.
- Because every screen decides "completed" from the best score, a backfilled lesson not already completed whose answers would pass is stored at the highest score under the pass mark (8/11 for 11 questions).

**SQL:**
- supabase/migrations/0015_progress_runs.sql: `lesson_progress.runs` (existing rows 1, new rows 0, re-run safe) and `apply_progress()` with `addRuns` and `completedAt` on run, `runs` on import-lesson. Old `attempt` and `import-exercise` entries are still written to `exercise_results`. Rollback: supabase/rollback/0015_progress_runs.sql (the 0006 function back, `runs` dropped); rollback_all mentions it.
- supabase/backfill/progress-v2-backfill.sql (one statement, idempotent) and progress-v2-counts.sql (8-row count check), generated by scripts/build-progress-backfill.mjs (`npm run build:progress-backfill`).
- rls.sql: the `runs` column and the run rules (19 new checks, 446 in all). test:sql: the backfill files match the index; the backfill and counts on fixtures (answers only, passing answers kept under the pass mark, completed and in-progress records, worse answers, a reading text, removed ids, twice); 0015 on a database with rows, its rollback and a re-run.

**Code:**
- lib/progress-validate.ts, lib/progress-sync.ts, lib/progress-db.ts: `exercise_results` is never read; replies keep `exercises: {}`; `runs` read back; reset still deletes all three tables.
- lib/progress-merge.ts (`applyRun`, run counts in imports and merges), lib/progress-core.ts (local records count runs), lib/progress-outbox.ts (runs go out as `run` with `addRuns`; `drainAnswers`, `applyAnswers`, `mergeAnswers`; answers never queued or sent).
- lib/progress-store.ts: answers go to the account's local detail (`parlons-progress-v1:local:<userId>`), kept at sign-out, shown only to that account, merged into reads (early reads too); old outbox answers and an old cache's answers move there; imports send lessons with `runs` and writing tasks, and merge signed-out answers locally; the local key keeps answers after an import.
- Tests: progress store, import, local, session, sync, merge, validate, local store and summary tests updated or added (157 pass). scripts/check-progress-db.ts rewritten for v2 (needs 0015; deletes its own rows when it started empty). e2e: progress.spec (runs 1 then 2, no exercise rows, answers survive a reload), reading.spec (runs 1, no exercise rows), production-smoke step 4, subscription-preview (lesson rows kept).
- Docs: the plan (answers, as built, your steps, CSV export steps), db-setup.md (0015, tables, undo).

**Checks:** validate:content, test:content and test:reading (27), test:checker (36), test:review (95), test:progress (157), tsc, build, test:no-supabase-env, test:gating (fresh server, stopped afterwards), test:webhook (155), test:checkout (93), test:safe-next (7), check:sql (40 sources) and test:sql pass. test:progress-e2e: 8 passed, 2 failed, 2 did not run: the two sync tests fail with 42703 (no `runs` column) because 0015 hasn't run on the real database yet; to be re-run after 0015 (then npm run build, done).

## Progress v2 backfill: completion from answers (Prompt 92)

**Owner's decision** (replaces answer 6 in docs/plans/progress-v2.md): a lesson not already completed whose last answers reach the pass mark is marked completed, with its real score and the time of its latest answer as the completion date. A capped score is never stored.
- scripts/build-progress-backfill.mjs, regenerated supabase/backfill/progress-v2-backfill.sql: no cap; new rows and in-progress rows whose answers pass become completed at the latest answer; completed rows keep their completion; last_run_at and runs unchanged as before.
- progress-v2-counts.sql: row 7 is now "after = before + row 9 before"; new row 9 (pairs whose answers pass, lesson not completed; 0 after).
- test:sql: fixtures for answers-only passing (completed, n/n), one under the pass mark, in-progress records reaching n/n and exactly the pass mark (real score kept), completion dates, and the 9-row counts.
- Plan: answer 6, sections 2.3, 3.1, 6 and 8.2 updated.

**Checks:** check:sql and test:sql pass.

## Progress v2 step 2: per-question data removed (Prompt 92)

**Owner's decision** (answer 11 in docs/plans/progress-v2.md): the backfill counts were right, so step 2 goes ahead without the 14-day wait and without the CSV copy. The empty table stays.

**SQL:**
- supabase/migrations/0016_progress_no_answers.sql: `apply_progress()` acknowledges `attempt` and `import-exercise` entries and writes nothing for them; the 6,000 exercise cap is gone. Rollback: supabase/rollback/0016_progress_no_answers.sql (the 0015 function). rollback_all.sql header covers 0016.
- supabase/backfill/progress-v2-delete.sql (generated with the backfill and counts files, which are unchanged): refuses before 0016, runs the backfill once more, refuses and deletes nothing unless count rows 3, 4 and 9 are 0, deletes every `exercise_results` row, reports 0.

**Code:** lib/progress-validate.ts (old per-question entries listed as `ignored`, `SyncItem` without them, answer checks removed), lib/progress-sync.ts (ignored entries answered as applied, never sent), lib/progress-db.ts and app/actions/progress.ts (reset leaves `exercise_results` alone). scripts/validate-content.ts: the exercise cap and its 80% warning removed; lesson records 600 (warning at 80%), writing tasks 200, at most 1,000 graded exercises per lesson.

**Tests and checks:** rls.sql (old entries write nothing, no exercise cap, `apply_progress` never names the table), test:sql (0016, the deletion's guards, its result, a re-run, 0016's rollback), progress validate/sync/store/import/local tests and the fake server, scripts/reading.test.ts, scripts/check-progress-db.ts (needs 0016), e2e progress/reading/review specs and the prod smoke test (no `exercise_results` rows). e2e/progress.spec.ts also fixed: the sign-back-in check now expects the best after the second run (a step 1 test bug: the second run can raise the best).

**Docs:** docs/plans/progress-v2.md (answer 11, status, section 9 with your steps), docs/db-setup.md (0016, the deletion, tables, size SQL, undo), docs/plans/progress.md (sections 4 and 13.4 point to v2), docs/project-state.md (storage: about 5 KB per typical learner, 100 KB for everything).

**Not done:** the slimmer content index; the deletion needs the exercise ids, so it waits for the table drop.

**Your order:** 0016, rls.sql, progress-v2-delete.sql, then deploy, then test:prod-smoke (section 9.2).

**Checks:** validate:content, test:content and test:reading (27), test:checker (36), test:review (95), test:progress (159), test:progress-e2e (12 of 12, then npm run build), tsc, build, test:no-supabase-env, test:gating (fresh server, stopped afterwards), test:webhook (155), test:checkout (93), test:safe-next (7), check:sql (43 sources) and test:sql (16 migrations twice, rls.sql 431 checks, access-over-time 58).

## Mobile header: Pricing beside the menu (Prompt 93)

**Below md only:** the header shows the logo, a Pricing button (accent, `/pricing`) and the Menu button. The menu holds Lessons (`/pricing`, unchanged), Reading, Practice (`/practice`), Daily review (`/review`), Progress, then Sign in or the signed-in state. Esc, click outside and navigation still close it; the panel floats over the page, so nothing shifts.

**Code:** components/site-nav.tsx (the account control is rendered once: the panel is `display: contents` from md up, so it joins the desktop row where it was). app/layout.tsx: the logo is `text-lg` below 360 px so the row fits at 320 px.

**Desktop:** unchanged; header screenshots at 1280 and 800 px were byte-identical before and after.

**Tests:** e2e/reading.spec.ts: the header at 375 and 320 px (Pricing outside the menu, no overlap or sideways scroll, items and targets in order, Sign in last, no shift, Esc, click outside, keyboard, navigation) and a desktop test (links, targets, Sign in at the end of the row, no Menu or Pricing button).

**Checks:** validate:content, test:content, test:reading, tsc, build, test:gating (fresh server, stopped afterwards), test:progress-e2e (14 of 14, then npm run build): all pass.

## Reading: texts 6 to 10 for A1, A2 and B1 (Prompt 94)

**Texts:** 15 new texts, all premium, written as in docs/reading-writing-log.md ("Texts 6 to 10": titles, types, topics, word counts and the quality checks). A1: *Le marché du dimanche*, *Une semaine à la montagne*, *Des choses à donner*, *Ce soir, au cinéma ?*, *Le pique-nique de la famille Martin*. A2: *Des vacances à Port-Ravel*, *Ateliers téléphone à la bibliothèque*, *Le camping des Trois Pins recrute*, *Un mois pour mieux dormir*, *La tortue de Monsieur Blanc*. B1: *Un dimanche sans écrans*, *Bénévole pour la fête des Lanternes*, *Elle a commencé à courir à cinquante ans*, *Le concours de tartes*, *Premières semaines à la fac*.

**Rule and totals:** lib/reading.ts `TEXTS_PER_LEVEL` (A1, A2, B1 10; B2, C1, C2 5), `order` up to that number; free texts unchanged (A1 1–4, A2 1–4, B1 1–2, B2 1–2), so texts 6–10 are premium. `EXPECTED_READING_TOTALS` 45 texts, 270 questions. scripts/validate-reading.ts checks the per-level counts.

**Phone numbers:** Arcep decision 2018-0881 as modified (numbering plan of 1 January 2026, "Numéros pour oeuvres audiovisuelles"): 01 99 00, 02 61 91, 03 53 01, 04 65 71, 05 36 49, 06 39 98, then 4 digits. lib/reading.ts (`FICTION_PHONE_PREFIXES`, `frenchPhoneNumbers`, `isFictionPhoneNumber`); validate:content rejects any other French number in a reading's title, description, text, questions, evidence or glossary. Fixed (ids unchanged): *La fête de la rue des Lilas*, *Les cours de cuisine de Margot*, *Peux-tu garder Pacha ?*, *Travaux dans l'immeuble*, and the two test fixtures.

**Generated:** lib/generated/reading-published-ids.json, lib/generated/progress-index.json, and the three supabase/backfill files (15 new rows each; nothing to run again, `exercise_results` is already empty).

**Wording:** /reading and /practice and public/llms.txt no longer say "five per level" (/reading: "ten per level from A1 to B1 and five from B2 to C2").

**Docs:** CLAUDE.md (reading conventions: counts, access, phone numbers), docs/plans/reading.md (status, section 6, new section 11), docs/reading-writing-log.md, docs/review-needed.md (the 15 titles and points to confirm), docs/reviewer-brief.md, docs/review/reading-a1-b1-6-10.txt (bundle for the reviewer).

**Tests:** scripts/reading.test.ts: access by order up to 10, complete levels (A1 needs 10), order 11 refused, the site has 45 texts in order, and the phone-number check (fiction ranges accepted in every format, other numbers refused, times, dates and prices not taken for numbers).

**Checks:** validate:content, test:content (28), test:reading (28; leak scan of 1,256 premium needles from 33 texts), tsc, build, test:progress (159), and test:sql (the backfill files match the index): all pass.

## Reading texts 6 to 10 for B2 to C2, deadline in US time, pricing card wording (Prompt 95)

**Texts:** 15 new premium texts, written as in docs/reading-writing-log.md ("Texts 6 to 10: B2, C1 and C2": types, topics, word counts, quality checks). B2: *Le levain, nouvel ami des cuisines*, *Faut-il répondre aux messages le soir ?*, *Une proposition pour la cour*, *Apprendre à nager à l'âge adulte*, *La dernière rangée*. C1: *Le grand retour des conserves maison*, *Faut-il tout photographier ?*, *Lettre au sujet du cerisier*, *Une saison au refuge*, *Les martinets de la rue Haute*. C2: *Le retour de l'amertume*, *Faut-il tout mesurer ?*, *Lettre à une jeune collègue*, *Entretien avec un verbicruciste*, *La dernière veillée*.

**Rule and totals:** lib/reading.ts `TEXTS_PER_LEVEL` is 10 at every level; free texts unchanged (A1 1–4, A2 1–4, B1 1–2, B2 1–2). `EXPECTED_READING_TOTALS` 60 texts, 360 questions. Generated: reading-published-ids.json, progress-index.json and the three supabase/backfill files (15 new rows each; nothing to run).

**Deadline wording** (the deadline, timer and logic are unchanged: 2026-12-31T16:59:00Z): lib/pricing-offer.ts (`DEADLINE_ZONE` America/New_York, `deadlineTimeET`, `defaultEndsLabel`), components/founder-offer.tsx (the server and first render show "Ends 31 Dec, 11:59 a.m. ET", then the visitor's own zone as before; the screen-reader sentence says "at 11:59 a.m. ET"), the /pricing FAQ, /terms (section 3, "11:59 a.m. ET (16:59 UTC)"), /refund, public/llms.txt. The banner and the sign-in panel give only the date, which is the same in ET. Internal docs keep Bangkok.

**Pricing card:** lib/plan-features.ts holds the bullets. Introductory: "Beginner lessons (A1 & A2)", "A few free reading texts to try", "Exercises with instant feedback". Lifetime: the bold lead-in "Everything in Introductory, plus:", then the five bullets in the given order; the last becomes "Renews yearly; cancel any time" after the switch ("A new yearly plan is coming soon" when nothing can be sold, as before). The paywall's footer no longer says "Try all A1 & A2 lessons free before unlocking". validate:content checks "220+" against the B1–C2 lesson count (221) and "60" against the reading texts (60).

**Wording:** /reading ("ten per level"), llms.txt (60 texts); /practice needed no change.

**Docs:** CLAUDE.md (reading counts), docs/plans/reading.md (section 12), docs/reading-writing-log.md, docs/review-needed.md (the 15 titles and points to confirm), docs/reviewer-brief.md, docs/review/reading-b2-c2-6-10.txt.

**Tests:** scripts/reading.test.ts (10 texts per level, access pattern, 60 texts), scripts/test-validate-content.ts (the pricing numbers), lib/pricing-offer.test.ts (the ET label), lib/manage-subscription.test.ts, e2e/pricing.spec.ts and scripts/test-gating.mjs (ET wording, card bullets in order, old bullets gone).

**Checks:** validate:content, test:content (28, with test:reading; leak scan of 2,027 needles from 48 premium texts), tsc, build, test:progress (159), test:checkout (94), test:gating (2,940 checks, fresh server, stopped afterwards), test:progress-e2e (14 of 14, then npm run build): all pass.


## Listen buttons (device text-to-speech) (Prompt 96)

**How it works:** the browser's own speech (Web Speech API): no audio files, server calls, storage of text or third-party accounts. lib/speech.ts (pure: `pickFrenchVoice` takes fr-FR first, then any fr-* or plain fr, preferring Google, Microsoft "Online (Natural)" and enhanced voices, then the device default; `speechParts` / `itemChunks` / `paragraphChunks` clean the text: no brackets, "+ infinitive"-style slots, markup, guillemets or gaps (…), and "A / B" or "A → B" read both with a 350 ms pause; long texts go sentence by sentence, with 600 ms between paragraphs). lib/speech-player.ts (one player per page: waits for `voiceschanged`, with a 3 s fallback; starting one button stops any other, a second tap stops it; stops on pagehide and when a playing button unmounts; a double end event can't repeat a chunk). components/listen.tsx: `ListenButton` (40 × 40 px speaker icon, muted grey, accent while playing, "Listen" / "Stop"), `ListenAllButton` ("Écouter le texte" / "Arrêter"), `SlowSwitch` (🐢, rate 0.7, localStorage `parlons-listen-slow` in try/catch; invisible and unfocusable until a French voice is known, so it keeps its width), `VoiceNote`.

**Where:** vocab tables (a narrow last column; the Slow switch in the English header, which now spans the icon column), lesson examples (icon at the right end of the French line, in a slot kept either way), reading texts (a row above the text with "Écouter le texte" and "🐢 Lent"; an icon in the right margin of each paragraph from 1024 px, in the paragraph's top-right corner below that, with right padding so no text runs under it; an icon at the end of each glossary row, now 40 px tall), and /review (the Slow switch beside the counts, one icon under the French side of the card). Reading pages use French labels ("Lent", "Écouter le paragraphe N", "Écouter", "Arrêter"), per the reading-language rule. Without speech or a French voice nothing appears and nothing moves. Premium texts: buttons only inside the granted body; they read the strings already on the page.

**Pronunciation lessons** (tag `pronunciation`: a1-alphabet-and-accents, c1-culture-french-poetry): "Computer voice, may not be perfect." just above the first table or under the first example, shown only with a voice (its line is kept either way).

**Pricing:** lib/plan-features.ts, Lifetime bullets: "Listen to the vocabulary, example sentences and every reading text" after the reading line (scripts/test-gating.mjs updated).

**Also fixed:** at 320 px the related-lesson chips under a lesson made the page scroll sideways (long titles); components/lesson-ui.tsx (`min-w-0` on the chips, `shrink-0` on the type badge).

**Size:** the Listen code is about 6.2 KB minified, 2.8 KB gzipped, in the lesson, reading-text and /review pages only.

**Tests:** lib/speech.test.ts (npm run test:speech, now part of test:content): voice choice, cleaning, sentence and paragraph chunks, and every vocab, example and glossary string in content/ speaks no English or symbols. e2e/listen.spec.ts (in test:progress-e2e; speechSynthesis stubbed): a vocab row and an example speak their French in fr-FR; Slow changes the rate on every button, every switch follows, a reload keeps it and the reading page shares it; one at a time and a second tap stops; keyboard; the pronunciation note; "Écouter le texte" reads every sentence in order and stops on "Arrêter"; paragraph and glossary icons; no French voice: no buttons, no switch, same layout; no layout shift and no text under a button, 40 px targets, no sideways scroll at 320 px, 375 px and desktop on a lesson, a reading text and /review (TEST account; rows deleted at the start and end).

**Checks:** validate:content, test:content (28, plus test:speech 6 and test:reading 28), tsc, build, test:gating (2940 checks, fresh server, stopped afterwards), test:progress-e2e (22 of 22, including 8 new Listen tests; then npm run build): all pass.

## Placement test (Prompt 97)

**Page:** /placement (static; components/placement-test.tsx). Up to 20 original questions (lib/placement-questions.ts), four per level, A1, A2, B1, B2, C1, in that order: 15 multiple-choice and 5 fill-in (one per level). Instructions in English, questions in French; an "I don't know" button counts as wrong. Checked in the browser with lib/check-answer.ts (accents forgiven, as in lessons); no feedback per question.

**Scoring** (lib/placement.ts): a level is passed with 3 of 4; the suggested start is the level after the highest one passed, provided every level below it had at least 2 of 4; the test stops once 3 answers at one level are wrong (nothing after could change the result). Results: A1, A2, B1, B2, or "C1 or above" (stored as `C1+`), with one sentence ("You got 12 of 15 questions right and passed every level up to B1, so B2 is the place to start.") and a button to /lessons/<level> (C1 or above: /lessons/c1; paid levels show their usual page).

**Saving:** lib/placement-store.ts. The result (level and time only) goes to localStorage `parlons-placement-v1` (try/catch) as soon as the test ends; signed out, no server call is made. Buttons: "Sign in to save your result" (Google, back to /placement) and "Continue without signing in". Signed in: app/actions/placement.ts `savePlacementAction` (user from the session, the learner's own client, RLS; an older result never replaces a newer one; the client's time is used when plausible, else now). components/placement-sync.tsx (in the layout) saves a local result to whichever account signs in on this browser, on any page. A signed-in learner with a saved result sees it on /placement with "Take it again".

**Migration 0017_placement.sql:** profiles.placement_level ('A1', 'A2', 'B1', 'B2', 'C1+') and placement_taken_at, set together (two checks), and a column update grant to authenticated; the existing "profiles: update own" policy keeps it to the learner's own row. Rollback: supabase/rollback/0017_placement.sql; rollback_all.sql notes it. supabase/tests/rls.sql: own save, C1+, unknown level and missing date refused (23514), other profile 0 rows, anon refused, column privileges. scripts/test-sql.mjs: 0017 on an existing profile, the learner's own update, rollback twice, re-run.

**Prompts:** components/placement-prompt.tsx, "Not sure where to start? Take the placement test" under the home buttons and the /lessons intro. Hidden for a signed-in learner with a saved result or access (an unknown access answer hides it, as for the banner); signed-out visitors always see it. A pre-paint script (lib/placement-store.ts `PLACEMENT_PRE_PAINT`, CSS in app/globals.css) hides it for a signed-in browser until decided; its slot is kept, so nothing shifts.

**Links:** sitemap (/placement, 0.8), public/llms.txt (one line), indexable (canonical /placement).

**Checks in validate:content:** scripts/validate-placement.ts: ids unique, `placement-<level>-q001` matching the level, and stable against scripts/placement-published-ids.json (both ways); multiple-choice has 2 to 5 options and exactly one answer among them; fill-ins have one ___ gap and no answers that differ only in accents, capitals or punctuation; every level has the same number of questions, in order.

**Size:** /placement's own JS is 13.7 KB minified, 4.9 KB gzipped (the questions, scoring, checker and UI). Every page also carries about 1.6 KB minified for the save-after-sign-in hook and the prompt rules. No new dependency.

**Also:** components/auth-button.tsx exports `startGoogleSignIn`; e2e/helpers.ts `signIn` takes an optional account; lib/access.test.ts lists app/actions/placement.ts as a call site of hasActiveEntitlement. B2 q002 was rewritten with single-word connectors after the review leak scan found two paid B2 vocab phrases (*par conséquent*, *en revanche*) in the bundle. docs/review-needed.md: the 20 questions and the scoring.

**Tests:** lib/placement.test.ts and scripts/validate-placement.test.ts (npm run test:placement, part of test:content): scoring, stopping early (3 wrong at a level, in a row or not), each result, the floor rule, the stored result, the saved time, the prompt rule, every key passes the checker, each validator error. e2e/placement.spec.ts (in test:progress-e2e): signed out (prompts shown, take the test, B2 with its sentence, continue without signing in, refresh keeps it, a free level's button, no server action called); stopping early (A1 after 3) and all right (C1 or above); signed in (SUBSCRIPTION_TEST account: a result taken signed out is saved on sign-in, prompts hidden, another browser sees it); paid (TEST account: no prompts).

**Privacy page (owner's wording):** app/privacy/page.tsx, section 4 (Supabase) adds "and your placement test result (level and date)"; Last updated: 2 December 2026.

**Checks:** validate:content, test:content (28, plus test:speech 6, test:reading 28, test:placement 14), test:checker (36), test:reading (28), test:review (95), test:progress (159), tsc, build, test:no-supabase-env, test:gating (fresh server; an orphaned `next start` on port 3000 was stopped first, and the test server afterwards), test:webhook (155), test:checkout (94), test:safe-next (7), check:sql and test:sql (17 migrations twice, rls.sql 446 PASS): all pass. test:progress-e2e: 25 of 26 pass, then npm run build; the signed-in placement test fails until 0017 is run on the live database ("Could not find the 'placement_level' column"). The first run also caught the pre-paint flag sharing the prompt's attribute on `<html>`; it's now `data-placement-check`.
Checks for the privacy change: tsc, test:checkout (94, its privacy test now expects 2 December 2026), build: pass.

## Conjugation trainer step 1: verb data (Prompt 98)

**Data:** public/conjugation/index.json (11.3 KB, 2.2 KB gzipped: persons, the 13 tenses with their levels, free tenses, and the 100 verbs with rank, English, pronominal and free flags) and public/conjugation/verbs/<slug>.json (100 files, 1.5 to 3.0 KB each, about 0.6 KB gzipped; 184 KB in all, 57 KB gzipped). Static, served from the CDN; premium verbs and tenses will be locked in the page only (owner's decision). No page yet.

**Verbs:** lib/conjugation-verbs.ts, the 100 most common verbs by approximate frequency rank. Impersonal verbs (falloir, pleuvoir) are left out because every person is asked. Free: ranks 1 to 20 (être … penser) in présent and passé composé. Slugs are permanent ids (scripts/conjugation-published-ids.json; the build refuses to drop one).

**Tenses:** présent, impératif (A1); passé composé, imparfait, futur proche, passé récent (A2); futur simple, conditionnel présent, plus-que-parfait, subjonctif présent (B1); futur antérieur, conditionnel passé, subjonctif passé (B2). No passé simple.

**Engine:** lib/conjugate.ts. Regular -er, -ir and -re verbs come from rules with the spelling classes (commençons, mangeons, achète, préfère, appelle, paie); irregular verbs give their présent, participle and irregular stems; imparfait, conditionnel and subjonctif follow the standard derivations; compound tenses are the auxiliary plus the participle (plural for nous, vous, ils with être). Forms include the subject pronoun with elision (j'ai, qu'il, je viens d'arriver), the reflexive pronoun for pronominal verbs (je me lève, lève-toi), and *que* in the subjonctif. A cell is one string or a list of accepted spellings (paie/paye, assieds/assois, 1990 spellings such as *connait*, and both auxiliaries for passer, sortir, monter, descendre, rentrer). pouvoir has no impératif (null).

**Answer rules:** lib/conjugation.ts `answerKey` (for the page in step 2): il/elle/on share one cell; with an être auxiliary, je/tu/nous/vous accept either gender, elle/elles expect the feminine and accept the masculine with a hint, on accepts every agreement.

**Build and checks:** npm run build:conjugation (scripts/build-conjugation.ts, byte-identical output). npm run test:conjugation (scripts/conjugation.test.ts, 14 tests, now part of test:content): files up to date; every verb has every tense and person (impératif 3); auxiliaries and participles against a list written in the test; 87 rows of irregular and spelling-change forms against a second hand-written table; no empty, untidy or repeated forms; elision applied and never before a consonant; compound tenses built from the auxiliary's own forms; futur proche and passé récent; reflexive pronouns; the free list exactly as decided; answer rules; file sizes. Injected errors (a wrong participle, auxiliary and future stem) were caught. docs/review-needed.md: the full verb list with the claims to confirm.

**Checks:** validate:content, test:content (with test:conjugation 14), test:reading (28), tsc, build: all pass. Not a content check, but run because it scans public/: test:review fails (94 of 95): its leak scan finds 38 paid vocab cards (for example *envoyer*, "to send"; *j'irais*) in public/conjugation, because verb forms are now public static data. Excluding public/conjugation from that scan needs the owner's decision.

## Conjugation data stays public; narrow scan exception (Prompt 99)

**Decision (owner):** conjugation tables stay public in public/conjugation, locked in the page only (Option A). The decision and its reason are in docs/plans/conjugation.md, and docs/plans/reading.md points to it.

**Scan exception:** scripts/leak-scan.ts `SCAN_EXEMPT_DIRS` lists public/conjugation and nothing else. The review and reading scans skip it. Every other public file, client bundle and prerendered page is still scanned, and both scan tests fail if the list changes.

**Guard:** scripts/conjugation-format.ts allows only index.json and verbs/<slug>.json, with exactly the known fields, a short "to …" meaning, and verb forms (a subject or *que*, at most 6 words, letters, apostrophes, spaces and hyphens only).
- It runs in test:conjugation (now 15 tests), test:review and test:reading.
- test:conjugation plants seven kinds of extra content (a note, an example sentence, punctuation, a long meaning, an extra tense, an extra file, an extra index field) and checks that each one is caught.

## Conjugation trainer step 2: the page (Prompt 99)

**What it does:** /conjugation (static). A searchable verb list (French or English, accents optional) in a fixed-height box, each verb with its English, Free or a lock, and its best scores. "One verb, one tense": tenses grouped A1 to B2, six boxes (three for the impératif), Check marks each form right or wrong with the correct form and a Listen button, then Try again. "Mixed drill": 10 questions (random verb, tense and subject from what the learner can open), optional level filter. Accent buttons (é è ê ë à â ç î ï ô û ù œ) insert at the cursor without taking focus. Details in docs/plans/conjugation.md, "Step 2".

**Locks:** in the page only. Signed out or without access: lock badges, and choosing a premium verb or tense shows the lock with "See pricing →" (/pricing). A failed access check shows "Couldn't check your access" with Retry. The label is "Lifetime access" before the founding-offer deadline and "Paid access" after.

**Answer rules (lib/conjugation-check.ts):** on top of `answerKey`. Subject and *que* optional; reflexive pronoun required (note); accents count (wrong, with a note); *je ai* wrong (elision note); hyphens, capitals, spacing and apostrophe style ignored; il/elle/on follows the subject typed (elle est allé: accepted with the agreement hint).

**Results:** localStorage only (`parlons-conjugation-v1`, try/catch), best per verb and tense. Nothing sent to the server (checked in e2e). Covered by the privacy page's existing "stored locally on your device" line; not changed.

**Verb pages:** /conjugation/<slug> for the 100 verbs. Free verbs: présent and passé composé tables (with the *être* agreement shown from the data), Practise button, indexable, in the sitemap (20 URLs). Premium verbs: name and lock (Practise with access), noindex, not in the sitemap, no English meaning in the HTML (it would trip the paid-vocab scan with *envoyer* "to send"). The trainer fetches the data from public/conjugation, so no page or bundle holds it; test:review and test:reading pass unchanged.

**Links:** mobile menu after Practice; desktop header after Reading (owner's request in this prompt, replacing "don't change the desktop header"); a block on /practice; one llms.txt line.

**Bug found by e2e and fixed:** in the Mixed drill, "Next" and "Check" shared one button element, which became the submit button during the click and submitted the next question empty. The buttons now have distinct keys.

**Tests:** lib/conjugation-check.test.ts (10 tests, in test:conjugation, now 25): whole form or without subject/que, elision, accent mistakes wrong, être agreement for every subject, reflexives, variant spellings and both auxiliaries, every stored form of all 100 verbs typed back is right, Mixed drill questions, score storage. e2e/conjugation.spec.ts (6 tests): être scored with an accent button and kept after refresh; premium tense and verb locked signed out; the free verb page at 320 px and the sitemap; the Mixed drill answered from the data (5/10); the TEST account with premium open and a failed check showing the neutral state; JS size and the desktop header at 768 px. reading.spec.ts header tests include Conjugation. test:gating: six /conjugation checks (indexable pages, noindex premium page with no table, index.json served as the static file, 404 for an unknown verb).

**JS size:** /conjugation loads 17 scripts, 672 KB raw, 194 KB gzipped (/reading: 203 KB).

**Checks:** validate:content, test:content, test:checker (36), test:reading (29), test:review (96), test:progress (159), tsc, build, test:no-supabase-env, test:webhook, test:checkout (94), test:safe-next (7), check:sql, test:sql: all pass. test:gating passes (one failure on the first run, not captured, then three clean runs on fresh servers). test:progress-e2e: two full runs each had one different failure in a spec this change doesn't touch (placement "paid" once, listen "375 px layout" once); each passed alone (placement 4/4, listen 24/24 over 3 repeats), and the conjugation and header tests passed in both runs. Normal build restored after.

## Reliable test suites (Prompt 100)

**Diagnosable failures:** test:gating writes test-output/gating/<time>/ (git-ignored): server.log and, on failure, failures.md with each failing check's request, headers, status, time and a response excerpt (the founder-offer API and server-action checks attach their own responses). test:progress-e2e keeps each failure's Playwright trace and screenshot in test-output/e2e/. Both print where.

**Fresh servers, nothing left over:** scripts/server-control.mjs. test:gating starts its own `next start` on a free port (unless BASE_URL is set), waits until it answers a page (not a fixed sleep), and stops it on exit; a server left by a killed run is stopped first (only if that PID still listens on its port). test:progress-e2e stops anything on Playwright's port 3200 first, and Playwright starts `node …/next start` instead of npx, so stopping it leaves no orphaned next-server on Windows.

**Reproduction (before the fixes):** test:gating 5 runs: 5 failed "an unknown verb is a 404" (status 200), and 3 hid an ECONNRESET behind a silent retry. test:progress-e2e 3 runs: all 3 failed the Listen "no layout shift" test (desktop). Placement and review sync didn't fail in these runs.

**Causes and fixes:**
- *Unknown verb 404 (gating):* with Partial Prefetching, a path generateStaticParams didn't list streams its shell (200) before notFound() runs, the first time a server sees it. Next adds noindex, and later requests get the cached 404 (Next 16 docs: not-found.md and loading.md, "Status codes"). The same holds for unknown lesson and reading paths. So it failed on a fresh server and passed on a warm one. The check now requires the not-found page with a 404, or a 200 with noindex. Not changed in the app (see below).
- *ECONNRESET (gating):* seconds of disk scanning between two batches of requests left the test's keep-alive connection idle past the server's 5-second keep-alive, so the next request met a closed socket. The old code retried silently. The scans now run before the first request (each level's folder walked once), and network errors are no longer retried: they fail the check and are listed in failures.md.
- *Listen layout (e2e):* the test measured "before" once one element in main had React attached. On a warm server that came while the practice question was still being put in place (0 × 0), though its space was reserved and nothing moved, so it isn't a layout shift in the app. `hydrated()` now waits until the page has settled: React attached, no streamed part still hidden, the practice question laid out, fonts loaded.
- *Placement "paid" (e2e, seen in Prompt 99):* signed in, /placement shows a loading box until getPlacementStatusAction answers (Supabase calls), and the test gave "Start the test" the default 5 s. It now waits for the page's decision (the loading box gone, 20 s, the same allowance as the prompts in that spec).
- *Fixed waits that could race:* signIn waited a flat 200 ms for the session cookies (it now waits until they're written and fails clearly if not); after "Sign out", progress.spec and review.spec waited a flat 1 s (signedOut() now waits until the session cookie is gone and the header offers Sign in); review.spec's 1.5 s before the no-card-text check is now "network idle". The earlier Daily review sync failure didn't recur; the sign-out wait is the likely cause.
- *test:gating hang (found while fixing):* the own server kept Node alive after a passing run; the child is unref'd and the script exits explicitly, which stops the server.

**Real app bug:** none found. Worth knowing: a first visit to an unknown /lessons, /reading or /conjugation path answers 200 + noindex (a soft 404) until that server has rendered it once. This is documented Next behaviour; a Proxy check could make it a hard 404 if wanted.

**Proof:** test:gating 5 runs in a row, each on its own fresh server: 5 passed, no network errors, no server left running. test:progress-e2e 3 runs in a row: 3 passed (32/32 each). Full checks all pass: validate:content, test:content, test:checker (36), test:reading (29), test:review (96), test:progress (159), tsc, build, test:no-supabase-env, test:webhook, test:checkout (94), test:safe-next (7), check:sql, test:sql.

docs/auth-setup.md: test:gating no longer needs a server started by hand.

## Unknown paths are a real 404 (Prompt 101)

**dynamicParams can't be used:** every valid lesson, level, reading and verb path is generated ahead of time, but `export const dynamicParams = false` fails the build with cacheComponents on ("Route segment config "dynamicParams" is not compatible with `nextConfig.cacheComponents`", tried on /conjugation/[slug] and reverted; Next 16's migrating-to-cache-components guide says the same). That holds for all three routes, so all three use the fallback.

**The proxy check:** proxy.ts first asks lib/known-paths.ts `isUnknownPath()`, which answers true only for /lessons/<level>, /lessons/<level>/<slug>, /reading/<level>/<slug> and /conjugation/<slug> paths that don't exist. Those are rewritten to a path no route matches, so Next answers with its not-found page and status 404 before any page renders, with no Supabase call. Everything else (other routes, the routes' index pages, public/conjugation files, deeper paths) passes as before; next.config redirects (old lesson URLs, trailing slashes) still run first. Own keys only, so /lessons/constructor/x can't read Object.prototype.

**The list:** lib/generated/known-paths.json (9.7 KB: 6 levels, 326 lessons, 60 texts, 100 verbs), written by `npm run build:known-paths` from the same parsing the pages use and public/conjugation/index.json. validate:content fails when it's out of date (adding a lesson, text or verb means running the command). New test:known-paths (5 tests, in test:content).

**Gating test:** the 200 + noindex allowance is gone. New checks, on the run's fresh server: 13 unknown paths (unknown levels, A1 in capitals, prototype names, unknown lessons, texts and verbs, a gated lesson's slug under the wrong level) are 404 on the first visit as HTML and as RSC requests, show the not-found page, and hold no gated content; every one of the 492 existing pages answers 200; the proxy's list matches the build's prerendered routes exactly; and no locked page (gated lessons, premium texts and premium verbs, signed out: 349) holds any gated lesson's marker or answer, any premium text's markers, or a premium verb's forms.

**Valid pages unchanged:** every one of the 492 lesson, level, reading and verb pages answers 200 in test:gating; sign-in gating is unchanged (every gated lesson's HTML, RSC and prefetch forms hold none of its content, premium texts likewise, free lessons and free texts complete); test:progress-e2e passes 32/32 (free and paid pages, signed in and out).

**Checks:** test:gating 3 runs in a row, each on its own fresh server: 3 passed (26/26 unknown-path 404s, 492/492 pages 200, 349/349 locked pages clean, no network errors). Full checks all pass: validate:content, test:content (with test:known-paths 5), test:checker (36), test:reading (29), test:review (96), test:progress (159), test:progress-e2e (32/32), tsc, build, test:no-supabase-env, test:webhook, test:checkout (94), test:safe-next (7), check:sql, test:sql.

**Housekeeping:** a `next start -p 3000` started by hand in Prompt 99 had been left running; it was missed because my process check matched "next start" and its command line reads `next" start`. Stopped; checks now go by the listening port.

## C1 tense reference at /tenses (Prompt 102)

Rebuilt the AI Studio app (import/c1-reference) as a free page at /tenses, following docs/c1-reference-handoff.md. Its styling and code weren't copied: the page uses the site's tokens, chips and Listen buttons.

**Content:** content/tenses/tenses.json (18 tenses), made by a one-off port of the app's data/conjugationData.ts that applies all of section 1 and fails if any correction's target text is missing: 1 *pouviez*; 2 *que je / que j’*; 3 *privilégiions*; 4 *sache, sachons, sachez*; 5 devoir at the impératif is one note row, "quasi inusité à l’impératif"; 6–10 *oratoire*, *viable*, *strict*, *un relevé*, *Métaphorique*; 11 the conditionnel réfléchir example; 12 the gérondif savoir example; 13 *ont besoin de dons*; 14 futur -IR endings *ai…ont*; 15 "forme rare, peu naturelle" on *viens d’aller / de pouvoir / de devoir / de savoir / de venir*; 16 voix passive with présenter, choisir, and faire, prendre, mettre, voir, écrire, dire, résoudre, conduire (six forms each, agreement marks; *pris(e)*, *pris(es)*, *pris(e)(es)* for participles in -s); 17 `auTense()` in lib/tenses.ts gives *au présent*, *à l’imparfait*, *à la voix passive* (used in the verb dialog's "Contexte …"). Also: French casing for tense names (*Passé composé*), consistent pronoun spacing (*il / elle / on*), British spelling in English glosses (*favour*), and optional `memo` (Aide-mémoire) and `register` (Registre) fields, set only on the tenses where they apply (new French lines, listed for review).

**Code:** lib/tenses.ts (types, `auTense`, `spokenRow` for Listen: one clean pronoun with elision, the form alone for imperative and label rows, agreement marks dropped; `countLabel` for the real count), lib/tenses-data.ts (the only file read), scripts/validate-tenses.ts (in validate:content: shape, unique ids, endings, curly apostrophes, the corrected errors can't come back), lib/tenses.test.ts (new test:tenses, 6 tests, in test:content). Page: app/tenses/page.tsx (static, title and meta description) and components/tense-reference.tsx: category chips with real counts, a tense tab row (‹ ›, arrow keys, Home and End stay within the category; picking a category selects its first tense; the active tab is scrolled into view horizontally), rule, usage, example, the -ER / -IR / irregular columns (below lg, a -ER | -IR | Irréguliers switch), verb cards in a native modal `<dialog>` (Esc and a backdrop click close it, the page behind is inert). Listen: the example, each table (row by row) and each card, with the 🐢 Lent switch. lang="fr" on the reference, English parts marked lang="en". Text is 12 px or more.

**Elsewhere:** /tenses in the sitemap; lib/known-paths.ts answers 404 for anything below /tenses (tests added); import/ in .gitignore and excluded in tsconfig.json (tsc was checking the app's own files). docs/review-needed.md: new "tenses" section with all the new French content, riskiest first.

Not done (out of scope): quiz, search, theme switcher, nav links; verb-card examples have no English translation (the app had none).

**Build warning fixed:** the first build warned that `getTenses(file)` (a path passed in) made Turbopack trace the whole project. The page now reads a literal path (content/tenses), and the validator's file path carries `turbopackIgnore`, as in lib/reading.ts. Rebuilt: no warnings; /tenses is static (○).

**Checks (full set, each once; build and test:tenses again after the fix above):** validate:content, test:content (with test:tenses 6), test:checker (36), test:reading (29), test:review (96), test:progress (159), test:progress-e2e (passed), tsc, build, test:no-supabase-env, test:gating, test:webhook (155), test:checkout (94), test:safe-next (7), check:sql, test:sql (8). All pass; no server left running.

## Header: More dropdown, "Sign in" (Prompt 103)

**Desktop header** (components/site-nav.tsx): Lessons · Reading · Conjugation · Pricing · More ▾ · Sign in. Lessons still goes to /pricing (owner's choice this prompt). Progress moved from the row into More. **More** lists Tenses (/tenses), Progress (/progress), Placement test (/placement), Daily review (/review). It's a disclosure button with a link list (not an ARIA menu): opens on click, Enter or Space; Esc closes it and focus returns to the button; a click outside, focus leaving it, or a navigation closes it. The current page's item has aria-current="page" and accent colour, and the More button turns accent while one of its pages is open. The list stays in the markup (hidden) when closed, so the server HTML keeps the /progress link (test:gating's header check).

**Phone menu:** unchanged, with Tenses and Placement test added after Progress (Daily review and Progress were already there).

**Sign in:** the header button reads "Sign in" at every width (components/auth-button.tsx; " with Google" removed). Behaviour unchanged. The "Sign in with Google to…" panels and pricing buttons outside the header are untouched.

**Tests:** e2e/reading.spec.ts: phone menu list (8 items), the desktop row (More and Sign in after Pricing, on one line), and a new More dropdown test (order and hrefs, click, Enter, Space, Esc with focus return, click outside, navigation closes it, active page marked). e2e/conjugation.spec.ts: the 768 px row, with More and Sign in on the same line.

**Pre-existing failure fixed:** test:reading's build scan flagged *le poste* (an A2 premium glossary word) on /tenses since Prompt 102, from the example *Il a accepté le poste tout en sachant que…*. It's ordinary vocabulary, so scripts/reading-bundle.test.ts now counts the /tenses text as public, as it already did for free reading texts. Found on the first test:reading run; re-run once for the failure text, then after the build via test:content.

**Checks (full set):** validate:content, test:checker (36), test:review, test:progress, test:webhook (155), test:checkout, test:safe-next, check:sql with test:sql: pass. test:content and test:reading: failed on the first run (above), pass after the fix (test:reading 29). tsc, build, test:progress-e2e (33 passed, including the 5 header tests), build, test:no-supabase-env, test:gating (all, header Progress link 9/9): pass. No server left running.

## B1 translation audit (Prompt 104)

Report only, no content or code changed. Checked the English of every B1 vocab entry, Example, dialogue, longer-text translation and exercise prompt and option in the 59 B1 lessons; results in docs/translation-audit/B1.md (lesson, where, French, current and suggested English, severity). Totals: 2 high, 23 medium, 29 low. No B1 exercise takes a typed English answer, so none marks a natural English answer wrong. Inline glosses in running teaching text weren't checked line by line. Check set: none.

## B2 translation audit (Prompt 105)

Report only, no content or code changed. Checked the English of every B2 vocab entry, Example, dialogue, longer-text translation and exercise prompt and option in the 58 B2 lessons; results in docs/translation-audit/B2.md (lesson, where, French, current and suggested English, severity). Totals: 0 high, 48 medium, 50 low. No B2 exercise takes a typed English answer, so none marks a natural English answer wrong. Recurring patterns: *il s'en dégage* as "emerges from it", *engagé* as "committed", *à ta place* as "in your place", *nettement* as "clearly". Inline glosses in running teaching text weren't checked line by line. Check set: none.

## Founder spots in any currency (Prompt 107)
- Bug: 0005's get_founder_spots_left() counted only active purchases with amount <= founder_price_cents, but amount is in the buyer's currency, so founder purchases in CAD, EUR and so on weren't counted.
- New supabase/migrations/0018_founder_spots_any_currency.sql: founder_cap minus active purchases of the product in any amount or currency, leaving out provider_order_id like 'manual-%'; same security definer, search_path and grants. Rollback: supabase/rollback/0018_founder_spots_any_currency.sql (restores 0005's rule).
- Nothing else used the amount rule: checkout, webhook and the pricing page only read get_founder_spots_left().
- Tests: scripts/test-sql.mjs has a 0018 upgrade/rollback block (usd 800 + cad 1364 counted, manual grant and refunded not, cap floor 0). rls.sql seeds B's purchase as 1364 CAD and now needs 0001 to 0018; its comments and rollback_all.sql were updated. docs/db-setup.md describes the new rule (the test-access grant is left out by its manual- id).
- Full checks, each once: check:sql (with test:sql), validate:content, test:content (with test:reading), test:checker, test:review, test:progress, test:progress-e2e (33 passed) then build, tsc, test:checkout, test:safe-next, test:webhook (155 passed), test:no-supabase-env all pass. test:gating fails one check ("/pricing: the card bullets, in order"): caused by the owner's uncommitted removal of "Every future lesson and update included" from lib/plan-features.ts, not by this change; left alone.

## test:gating matches the pricing card (Prompt 108)
- The owner removed "Every future lesson and update included" from lib/plan-features.ts on purpose. scripts/test-gating.mjs no longer expects it among the card bullets and now checks it stays gone (with the other old bullets). test:gating run once on a fresh server: all checks passed.

## C1 translation audit (Prompt 109)

Report only, no content or code changed. Checked the English of every C1 vocab entry, Example, dialogue, longer-text translation and exercise prompt and option in the 57 C1 lessons; results in docs/translation-audit/C1.md (lesson, where, French, current and suggested English, severity). Totals: 1 high, 52 medium, 54 low, across 50 lessons. No C1 exercise takes a typed English answer, so none marks a natural English answer wrong. Recurring patterns: *je reste à votre disposition* as "I remain at your disposal" (4 lessons), *plus soigné* as "more careful", *spécialistes* as "specialists", and two dialogues that translate the French form being discussed. Inline glosses in running teaching text weren't checked line by line. Check set: none.

## C2 translation audit (Prompt 110)

Report only, no content or code changed. Checked the English of every C2 vocab entry, Example, dialogue, model-text and source-text translation, writing-task model and exercise prompt, option and answer in the 46 C2 lessons; results in docs/translation-audit/C2.md (lesson, where, French, current and suggested English, severity). Totals: 5 high, 24 medium, 76 low, across 42 lessons. All five high rows are c2-version exercises with typed English answers (ex009 to ex013) whose keys miss natural answers ("She couldn't stop herself laughing", "The bakery's closed on Mondays", "I'm happy to write to you", "She'd come back, maybe for good", "The school will shut…"). Suggested changes to English cues of translate-into-French exercises are marked CUE and keep the accepted French answers. Recurring: "I remain at your disposal" (2 lessons) and French dislocations copied into English with a colon.

## English contractions in the answer checker (Prompt 111)

- lib/check-answer.ts: `checkAnswer` takes an optional language. With "en", English contractions count as their full forms (n't, 'm, 're, 've, 'll, won't, can't/cannot/can not, let's; 'd as would or had; 's as is, has or a possessive). French ("fr", the default) is compared exactly as before.
- lib/types.ts, lib/lessons.ts: new optional exercise field `answerLanguage: "en"`, typed exercises only; the validator rejects any other value or type. components/exercise-player.tsx and scripts/b2-exercise-check.ts pass it on.
- c2-version: ex008 to ex013 and c2-review-writing ex003 set `answerLanguage: "en"`. Added the audit's High-table answers: ex010 "I am happy…", ex011 "stop herself (from) laughing" and "keep from laughing", ex012 "every Monday" (closed and shut), ex013 "will shut" (pupils and students). Contracted forms in the audit (She'd… maybe, bakery's, I'm happy) are accepted by the new rule. Dropped keys that only differed by a contraction (She'd…, I'm…, could not…), as they're now redundant.
- Tests: lib/check-answer.test.ts covers the English rule, compares every French answer in the course (with accent, apostrophe, case and contraction probes) against the old checker, and checks the c2-version keys and c2-review-writing ex003; scripts/test-validate-content.ts checks the new field.
- CLAUDE.md: one line on `answerLanguage` under the exercise-answer rules.
- Check set: content checks plus test:checker (validate:content, test:content, test:checker, test:reading, tsc, build): all pass. test:b2-exercises also passes (1303 exercises).

## Contact email on /pricing and in the footer (Prompt 112)

- app/pricing/page.tsx: new last FAQ question "How can I contact you?", with the wording from the prompt and support@frenchproperly.com as a mailto: link. The page has no FAQPage structured data, so there was nothing to update there.
- app/layout.tsx: "Contact" (mailto:support@frenchproperly.com) after Refund Policy in the footer. The link row now wraps (flex-wrap, centred) so five links fit at phone width.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build), test:checker and test:gating: all pass.

## A1 translation audit (Prompt 113)

Report only, no content or code changed. Checked the English of every A1 vocab entry, all 312 Examples, the dialogues and other French lines, and every exercise prompt, option and answer in the 49 A1 lessons; results in docs/translation-audit/A1.md (lesson, where, French, current and suggested English, severity). Totals: 0 high, 10 medium, 18 low, across 19 lessons. No A1 exercise takes a typed English answer, so none marks a natural English answer wrong or needs answerLanguage. One cue change, marked CUE (a1-greetings ex011, "ma'am" to "madam"). Recurring: *Moi, je…* as "Me, I…" (3 dialogues), *manger au restaurant* as "eat at the restaurant" (2 lessons), *se dépêcher* as a bare "I hurry". "Hello, sir/madam" for *Bonjour, monsieur/madame* left as taught. Check set: none.

## A2 translation audit (Prompt 114)

Report only, no content or code changed. Checked the English of every A2 vocab entry, all 526 Examples, the dialogues, longer texts and other French lines, and every exercise prompt, option and answer in the 56 A2 lessons; results in docs/translation-audit/A2.md (lesson, where, French, current and suggested English, severity). Totals: 0 high, 11 medium, 25 low, across 28 lessons. No A2 exercise takes a typed English answer, so none marks a natural English answer wrong or needs answerLanguage; no cue changes. Recurring: *Avec plaisir !* as "With pleasure!" for accepting an invitation (4 lines), *Depuis quand ?* as "Since when?" (a2-at-the-doctor, a2-depuis-pendant-il-y-a), "someone/something" in questions, *à midi* as "at noon". Also flagged: *Qu'est-ce que tu as ?* as "What's the matter with you?", and *la Chandeleur* as "the pancake day" (Pancake Day is Shrove Tuesday in Britain). Check set: none.

## Translation fixes: high items and A1 (Prompt 115)

English translations only; no French and no accepted answer changed. Sources: docs/translation-audit/*.md.
- b1-travel-problems: dialogue line 8 "Normally tomorrow." → "It should be here tomorrow."
- b1-expressing-doubt-certainty: v010 *sûrement* "surely, most likely" → "probably, most likely"; ex009's explanation, which repeated the gloss, changed to match.
- c1-culture-regional-languages: article translation "the majority of people live simply:" → "many people live quite happily with both:" (French: *beaucoup d'habitants vivent très bien avec les deux*).
- a1-near-future: "They're going to look for Marc." → "They're going to pick Marc up."
- a1-telling-time: dialogue line 3 "And the train, what time is it?" → "And what time's the train?"
- a1-modal-verbs, a1-writing-a-short-message: "eat at the restaurant" → "eat out".
- a1-er-verbs-present, a1-likes-and-dislikes, a1-hobbies-and-sports: "Me, I…" → "As for me, I…".
- a1-greetings: "ma'am" → "madam" in the Example, the café dialogue line and the ex011 cue.
- lib/generated/review-cards-paid.json regenerated (npm run build:review-cards), since validate:content flagged it as out of date after the B1/C1 changes.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Translation fixes: A2 (Prompt 116)

English translations only; no French and no accepted answer changed. Source: docs/translation-audit/A2.md. No exercise explanation or option used these glosses.
- a2-at-the-doctor: dialogue line 4 "Since when?" → "How long have you had it?"; v008 "Since when? How long?" → "How long (have you had it)?"
- a2-depuis-pendant-il-y-a: dialogue line 1 "Since when have you worked here?" → "How long have you worked here?"
- a2-emotions-and-feelings: v016 "What's the matter with you?" → "What's the matter? / What's wrong?"
- a2-culture-holidays-and-festivals: v009 "Candlemas, the pancake day" → "Candlemas (2 February, traditionally crêpes)"
- a2-pronoun-y: Example "Yes, I play it." → "Yes, I do."
- a2-negative-expressions: Example "They didn't come any more." → "They never came again."
- a2-time-expressions-past: dialogue line 3 "Me, I finished last night." → "As for me, I finished last night."
- a2-invitations: v006 and informal line 4 "With pleasure!" → "I'd love to!"; formal last line "Yes, with pleasure." → "Yes, I'd be delighted."
- a2-review-travel: model "With pleasure! I come from Canada…" → "I'd love to! I come from Canada…"
- lib/generated review cards rebuilt (npm run build:review-cards) for the three changed vocab glosses.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Translation fixes: B1 (Prompt 117)

English translations only; no French and no accepted answer changed. Source: docs/translation-audit/B1.md. No exercise explanation repeated these translations.
- b1-cause-and-consequence: line 1 "What heat today!" → "It's so hot today!"
- b1-conditionnel-present: line 4 "There would be a flight on 12 May, for 200 euros." → "There seems to be a flight on 12 May, for 200 euros."
- b1-culture-french-cinema: Example "The jury awards the best film and the best actor." → "The jury awards prizes to the best film and the best actor."
- b1-culture-french-republic: Example "Voters vote on Sundays." → "Voters go to the polls on Sundays."; dialogue "The voters vote here." → "This is where people vote."
- b1-demonstrative-pronouns: Example "These shoes are pretty, but these ones are cheaper." → "Those shoes are nice, but these ones are cheaper."
- b1-giving-advice (Example) and b1-review-hypotheses (model translation): "What would you do in my place?" → "What would you do if you were me?"
- b1-housing-and-renting: line 6 "The heating is in the charges." → "Heating is included in the service charges."
- b1-job-interview: follow-up email "I was very happy to see your company and your team." → "It was a pleasure to see your company and meet your team."
- b1-making-a-complaint: line 2 "What's happening?" → "What's the problem?"; ex013 reorder cue "Could the lift be repaired?" → "Would it be possible to repair the lift?"
- b1-making-suggestions: last line "Saturday, museum and bouchon, here we go!" → "Saturday it is: museum and bouchon!"
- b1-passive-voice-intro: line 4 "And the people? Are there any injured?" → "What about people? Was anyone hurt?"
- b1-plus-que-parfait: last line "He was nice. He let me travel." → "He was nice about it. He let me carry on with my journey."
- b1-review-home-money-problems: email "I attach to this email the hotel bill…" → "I attach the hotel bill…"; "…refund the hotel night…" → "…refund the cost of the night at the hotel…"
- b1-review-stories: model "Just as we arrived at the airport, the plane had just left!" → "By the time we got to the airport, the plane had just left!"
- b1-subjonctif-wishes-emotions: v005 "to prefer that, to rather" → "to prefer that, would rather"; Example "It makes me happy that you're calling me." → "I'm really pleased you're calling."
- lib/generated/review-cards-paid.json rebuilt (npm run build:review-cards) for the v005 gloss.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Translation fixes: B2 (Prompt 118)

English translations only; no French and no accepted answer changed. Source: docs/translation-audit/B2.md (Medium table). 64 replacements in 33 lessons.
- Patterns: *à ta place, j'aurais…* → "If I were you, I'd have…" (conditionnel-passe v005, Example, line 7); *sûrement* → "probably" (economy-and-business); *nettement* → "markedly" (presenting-data chart commentary, review-work report); *engagé(e)* → "politically engaged" (culture-french-press v014, Example, ex012 cue; review-arts v002 and model), song → "This protest song…"; *il s'en dégage* → "It gives off a sense of…" (describing-a-work-of-art Example, line 5, review; review-arts model); *je reste à votre disposition* → "Please do not hesitate to contact me if you have any questions." (negotiating letter).
- alternatives-to-passive line 7, argumentative-essay Example and essay, colloquial-french line 10, conditionnel-passe *bilan* (v015 and two Examples), debating summary, describing-a-work-of-art review ("we love / stays with us") and line 10, economy-and-business line 7, faire-causatif (two Examples, line 3), formal-report line 9, futur-anterieur Example and line 6, infinitif-passe line 2, mise-en-relief Example, mixed-conditionals line 2, negotiating (v018, Example, line 6, "looking forward to working with you", "That's all correct", "an opportunity"), nominalisation Example, nuancing-opinions line 3, participles-and-gerund line 4, presenting-data line 8, purpose-expressions Example, registers line 4 and story, relative-lequel lines 6 and last, reported-questions-orders line 6, reported-speech-past line 10, reporting-verbs Example, review-arts "breaks through", review-final model, si-plus-que-parfait v003 and line 2, social-issues dialogue line 2 (ex012 cue left as is), subjunctive-conjunctions line 2, subjunctive-relative-clauses lines 6 and 9, summarizing-an-article text.
- Not changed (not in the prompt's list): faire-causatif ex014 cue "(send for: venir)", v002 and ex explanation; review-arts ex cue "(a committed work)" and warning callout; culture-french-press running gloss "(committed)"; si-plus-que-parfait running gloss "(by bad luck)"; mise-en-relief v011 "deep down"; presenting-data v013, line 7 and ex cue "clearly"; reported-questions-orders ex cue "(not to insist)"; the four audit rows the prompt didn't list.
- lib/generated/review-cards-paid.json rebuilt (npm run build:review-cards) for six vocab glosses.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Translation fixes: B2 follow-up (Prompt 119)

English only; no French and no accepted answer changed.
- culture-french-press ex012: cue reverted to "This paper has a committed (engagée) editorial line." *Politiquement* isn't taught anywhere in the course, so "politiquement engagée" can't be added as a key, and "très engagée" would change the meaning. Running gloss "(committed)" → "(politically engaged)".
- faire-causatif: v002 "to send for, to call out (someone)" → "to have someone come, to call out (someone)"; ex explanation "Faire venir: to have someone come."; ex014 cue "(send for: venir)" → "(have … come: venir)" (key unchanged and still fits).
- review-arts: warning callout "a committed work" → "a politically engaged work". Exercise cue "(a committed work)" left as it is: with "a politically engaged work" and no French hint, a learner could type the untaught *politiquement*, which the key doesn't accept.
- si-plus-que-parfait: running gloss "(by bad luck)" → "(as bad luck would have it)".
- presenting-data: v013 "clearly, markedly" → "markedly"; teaching gloss "(clearly)" → "(markedly)"; line 7 "That's clearly better than before!" → "That's markedly better than before!"; ex cue "(clearly: nettement)" → "(markedly: nettement)" (key fits).
- reported-questions-orders: ex cue "(not to insist)" → "(not to push it)" (key *de ne pas insister* fits; the cue had no French hint).
- lib/generated/review-cards-paid.json rebuilt for the two changed glosses.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Translation fixes: C1 (Prompt 120)

English translations only; no French, accepted answer or exercise cue changed. Source: docs/translation-audit/C1.md. 53 replacements in 32 lessons (35 prompt items).
- Meaning: concession-and-hypothesis v003 *pour peu que* → "provided that, as long as (even slightly)" (summary table kept in step); advanced-connectors hearsay Example and line 6 ("apparently"); review-academic "benefits of the measure"; laicite "State schools are a special case. Under a 2004 law…", "Service users, on the other hand"; spoken-discourse-markers line 9; subjunctive-nuances Example; synthesis "how interested the public is"; review-final Example.
- English errors: may-68 "On the night of" (3); rhetorical-devices line 10 "Litotes!"; review-towards-dalf model.
- *Je reste / me tiens à votre disposition* → "Please do not hesitate to contact me…", fitted to each (diplomatic-language, formal-correspondence, register-shifting letter 4, review-living letter 3).
- Lines: concession line 10, auteur-cinema review, enlightenment Example, satire article, diplomatic (email, line 8), dissertation Example (ex prompt left), euphemism Example, oral-presentation, written-tasks (2), formal-correspondence reply, formal-debate (2), law line 8 "annul", leading-a-meeting (record; v006, Example and line 5 "If I may interrupt you"), participle-clauses (line 3; "president" → "chair" ×6, incl. ex004 explanation and teaching text), passe-anterieur line 3 and stylistic-inversion line 2 (French form kept), philosophy line 6, public-speaking, review-academic (2), review-final model, review-ideas (v001, Example, model), review-living text 1, review-style, register-shifting message 2.
- Not changed: review-ideas English teaching text "debate of ideas" (intro, heading, two paragraphs); "a litote" in rhetorical-devices and review-rhetoric explanations and euphemism-and-synonyms teaching text; dissertation essay "can change our attention" (different sentence); the items the prompt excluded.
- lib/generated/review-cards-paid.json rebuilt (npm run build:review-cards) for three vocab glosses.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Translation fixes: C2, plus C1 leftovers (Prompt 121)

English only; no French, accepted answer or exercise cue changed. Source: docs/translation-audit/C2.md. 42 replacements in 23 lessons (22 prompt items).
- C2 meaning: anglicisms-and-official-terms model ("mercatique" team); review-final Example and model; paronyms line 8; advanced-false-friends line 1 "very polite".
- C2 structure: agreement-with-infinitives Examples and review use a spaced en dash ("My daughter – I watched her…", both laisser Examples, "The young violinist – …").
- *Je reste à votre disposition*: negotiation v013 "please do not hesitate to contact me", summing-up Example, email 2; review-words revised letter.
- C2 lines: agreement-pronominal-verbs, agreement-with-infinitives "performed this well", contraction-de-texte title, francophone-literatures Example, medieval article, implicit-meaning "had promised…", interviews Example and transcript "these days", negotiation "two separate deliveries" (v016, ex explanation, teaching gloss, emails 3 and 4, line 7), reading-the-press "approved by", register-mastery Example and ex explanation "break in tone", review-literatures, review-mediation, review-reading.
- C1 leftovers: "a litote" → litotes (rhetorical-devices ex explanation, review-rhetoric two explanations, euphemism-and-synonyms teaching text); review-ideas English "debate of ideas" → "intellectual debate" (intro, heading, two paragraphs); dissertation essay "the way we pay attention".
- Not changed: "two slightly injured", "drawn by lot"; rhetorical-devices teaching text, table and warning callout still say "the litote" / "a litote" (not in the prompt).
- lib/generated/review-cards-paid.json rebuilt (npm run build:review-cards) for two negotiation glosses.
- Check set: content checks (validate:content, test:content, test:reading, tsc, build): all pass.

## Ten free reading texts for A1 and A2 (Prompt 122)

**Texts:** 10 new free texts, about 250 words each, written as in docs/reading-writing-log.md ("Free texts 5 to 9: A1 and A2": types, topics, word counts, coverage, structures, similarity, questions). A1: *Une semaine très sportive*, *La nouvelle bibliothèque de Rivebelle*, *On prend le train samedi ?*, *Une nouvelle voisine*, *Ma nouvelle routine*. A2: *Les examens sont finis !*, *Le Grenier de Fontbrune ouvre ses portes*, *Le carnaval de l'école des Marronniers*, *La soupe de ma grand-mère*, *Le café de la Fontaine*.

**Order and access:** the new texts are A1 and A2 orders 5–9 (free); the 12 premium texts there moved from 5–10 to 10–15 (only `order` changed; every id unchanged). lib/reading.ts: `TEXTS_PER_LEVEL` A1 and A2 15; `FREE_PER_LEVEL` A1 and A2 9; B1 to C2 unchanged.

**Length rule:** `targetWords(level, order)` in lib/reading.ts gives 250 to free texts after a level's first ones (A1 and A2 texts 5–9), so they need 213 to 287 words; every other text keeps its level's target. `wordRange` and the validator use it (the error now names the text's order).

**Totals and generated files:** `EXPECTED_READING_TOTALS` 70 texts, 420 questions. Regenerated: reading-published-ids.json (built from the committed list, so only the new ids were added), progress-index.json, known-paths.json and the three supabase/backfill files (10 new rows each; nothing to run).

**Pricing card** (lib/plan-features.ts): Introductory "A few free reading texts to try" → "Free reading texts from A1 to B2". Lifetime "All 60 reading texts" → "All 70 reading texts": validate:content requires the number to equal the real count (checkPlanClaims), so it couldn't wait for B1–B2.

**Wording:** /reading (metadata and intro: "fifteen each at A1 and A2, ten at every other level"), public/llms.txt (70 texts).

**Docs:** CLAUDE.md (reading counts, access, length rule), docs/plans/reading.md (section 13), docs/reading-writing-log.md, docs/review-needed.md (the 10 titles and points to confirm), docs/reviewer-brief.md (70 texts).

**Tests:** scripts/reading.test.ts (access pattern 15 texts at A1 and A2, the 250-word range for texts 5–9, orders up to 15, 70 texts), the premium fixture moved to order 10, scripts/test-validate-content.ts (pricing number 70), lib/known-paths.test.ts (70 texts), scripts/test-gating.mjs (new bullets; not run, it isn't in the content check set).

**Check set:** content checks (validate:content, test:content, test:reading with the leak scan of 2,018 premium needles, tsc, build): all pass.

## Prompt 123: test:gating after the free reading texts

Ran npm run test:gating once on a fresh server (its own next start on the Prompt 122 build; no orphaned server was running): all gating checks passed, including the new pricing bullets.

## Prompt 124: overlap check of the 10 new free reading texts

Compared the 10 new A1 and A2 texts with all 70 reading texts: topics, storylines (descriptions), names (shared proper nouns) and sentences (similarity 0.75 or more, and shared 6-word runs; scratch script, not committed). No topic repeats within a level. Overlaps listed in the reply: the closest are Monsieur Roux (une-nouvelle-voisine) and Madame Roux (le-marche-du-dimanche) at A1, the bedtime storyline of ma-nouvelle-routine and a2 un-mois-pour-mieux-dormir, yoga in two new A1 texts, and the email opening shared with ma-nouvelle-ecole. Nothing changed.

## Prompt 125: overlap fixes in three A1 free texts

- content/reading/a1/une-nouvelle-voisine.mdx: Monsieur Roux renamed Monsieur Mercier (text and questions).
- content/reading/a1/une-semaine-tres-sportive.mdx: new opening "Bonjour Mamie ! Ici, à Valbois, il fait beau et chaud. Et moi, je suis très sportive : voici ma semaine !" (262 words).
- content/reading/a1/ma-nouvelle-routine.mdx: rewritten away from bedtime and yoga (breakfast, walking to work, lunch in the park, cycling); description and questions ex001, ex002, ex005, ex006 rewritten, evidence re-checked; same id, question ids and glossary (253 words).
- Regenerated reading-published-ids, progress-index, known-paths and the backfill files; docs/review-needed.md and docs/reading-writing-log.md updated.

## Prompt 126: five free reading texts each for B1 and B2

- **New texts** (free, about 250 words, 6 questions each):
  - B1 3–7: mon-premier-covoiturage (email, transport), le-dimanche-elle-promene-les-chiens (interview, animals), la-nuit-des-etoiles-filantes (story, nature-and-weather), echanger-sa-maison-pour-les-vacances (article, travel-and-holidays), ma-premiere-repetition (email, culture-and-leisure).
  - B2 3–7: une-annee-de-cesure-et-apres (opinion, studies), le-marche-du-jeudi-soir (article, city-and-village-life), les-voix-du-faubourg (interview, technology-in-daily-life), lettre-a-ma-libraire (letter, shopping), la-nuit-de-la-grande-neige (story, nature-and-weather).
- **Order:** the 16 premium B1 and B2 texts moved from orders 3–10 to 8–15; ids are unchanged.
- **Code and data:** lib/reading.ts (B1 and B2 15 texts, free 1–7, 250-word target for texts 3–7), scripts/validate-content.ts (80 texts, 480 questions), lib/plan-features.ts ("All 80 reading texts"). Regenerated reading-published-ids, progress-index, known-paths and the backfill files.
- **Tests:** scripts/reading.test.ts, scripts/test-validate-content.ts, lib/known-paths.test.ts, scripts/test-gating.mjs.
- **Pages:** app/reading/page.tsx and public/llms.txt (fifteen each from A1 to B2, ten each at C1 and C2; 80 texts).
- **Docs:** CLAUDE.md (reading texts, length and access), docs/plans/reading.md (section 14), docs/reading-writing-log.md, docs/review-needed.md, docs/reviewer-brief.md.
- **Repeat check** against all 80 texts:
  - The surname Marchal became Morvan; the first name Claire became Sandrine.
  - The home-swap ending (an advert that exaggerates) was rewritten.
  - Five shared phrases were reworded, among them an interview question close to the B1 baker and B2 beekeeper interviews.
- **Glossary:** *le contrôleur* and *le comptoir* were removed because B1 already teaches them.
- **Check set:** content checks (validate:content, test:content, test:reading with the leak scan, tsc, build) all pass, and test:gating passed once on a fresh server.

## Prompt 127: the car-share payment tip

- content/reading/b1/mon-premier-covoiturage.mdx: the tip now reads "vérifie comment on paie : en ligne au moment de réserver, ou en espèces pour certains trajets". Ex006's explanation quotes the new sentence; its evidence and answer are unchanged.
- To stay within 287 words (now 284), I cut the sentence about Quentin's suit. The glossary entry *un costume* became *en espèces* ("in cash"), and the glossary ids are renumbered (not yet committed).
- Regenerated reading-published-ids, progress-index, known-paths and the backfill files. Updated docs/review-needed.md and docs/reading-writing-log.md.


## Prompt 128: 15 premium reading texts (A1, A2, B1)

- **Texts:** five premium texts each at the end of A1, A2 and B1 (orders 16 to 20), at each level's original length. The list is in docs/reading-writing-log.md, "Premium texts 16 to 20". Free texts and published ids are unchanged.
- **Level:** the first drafts had too many untaught words, so all 15 were rewritten against the course vocab; 0 to 3.7% of words are now unseen. Taught words were removed from the glossaries (*une majuscule*, *le quai*, *réciter*, *prévenir*).
- **Counts:** lib/reading.ts (`TEXTS_PER_LEVEL` 20 at A1, A2 and B1). scripts/validate-content.ts (95 texts, 570 questions). lib/plan-features.ts ("All 95 reading texts").
- **Tests:** test-validate-content, test-gating (bullet), known-paths.test (95), reading.test (20-character access patterns, orders 1 to 20, 95 texts).
- **Generated:** reading-published-ids, progress-index, known-paths and the backfill files.
- **Wording:** app/reading/page.tsx, public/llms.txt and docs/reviewer-brief.md (twenty each at A1, A2 and B1, fifteen at B2, ten at C1 and C2; 95 texts).
- **Docs:** CLAUDE.md (Texts and Access bullets), docs/plans/reading.md (section 15), docs/review-needed.md, docs/reading-writing-log.md.
- **Repeat check** against all 95 texts:
  - The surname Ferrand became Lhermitte, and the first name Zoé became Manon.
  - Nine near-identical sentences were reworded.
  - No storyline repeats at the same or an adjacent level.
- **Leak scan:** two premium strings that also appear on public lesson pages were reworded; the scan now covers 63 premium texts.
- **Check set:** content checks (validate:content, test:content, test:reading with the leak scan at 63 premium texts, tsc, build) all pass; test:gating passed once on a fresh server.

## Prompt 129: 15 premium reading texts (B2, C1, C2)

- **Texts:** five premium texts each at the end of B2 (orders 16 to 20), C1 and C2 (orders 11 to 15), at each level's original length (B2 497 to 613 words, C1 632 to 685, C2 767 to 883). The list is in docs/reading-writing-log.md, "Premium texts: B2 16 to 20, C1 and C2 11 to 15". Free texts and published ids are unchanged.
- **Level:** vocabulary coverage was checked against the course up to each level before finalising: 6.1 to 12.8% of words fall outside vocab, glossary and cognates, against 6.7 to 19.4% in the 28 earlier premium B2 to C2 texts. Two taught words were removed from glossaries (*le bail*, *une péniche*). There is no C1 form in B2 and no imparfait du subjonctif anywhere.
- **Counts:** lib/reading.ts (`TEXTS_PER_LEVEL` 20 from A1 to B2, 15 at C1 and C2). scripts/validate-content.ts (110 texts, 660 questions). lib/plan-features.ts ("All 110 reading texts").
- **Tests:** test-validate-content (110/109/111), test-gating (bullet), known-paths.test (110), reading.test (B2 pattern of 20, C1 and C2 patterns of 15, B2 "exactly 20", 110 texts).
- **Generated:** reading-published-ids, progress-index, known-paths and the backfill files.
- **Wording:** app/reading/page.tsx, public/llms.txt and docs/reviewer-brief.md (twenty each from A1 to B2, fifteen each at C1 and C2; 110 texts).
- **Docs:** CLAUDE.md (Texts and Access bullets), docs/plans/reading.md (section 16), docs/review-needed.md, docs/reading-writing-log.md.
- **Repeat check** against all 95 earlier texts:
  - *Les chevreuils de l'aube* was rewritten because its arc matched the new C1 trumpet story.
  - The cards piece got a new conclusion because it mirrored the C1 resolutions piece.
  - Thirteen near-identical sentences were reworded.
  - No names were shared.
- **Check set:** content checks (validate:content, test:content, test:reading with the leak scan at 78 premium texts, tsc, build) all pass; test:gating passed once on a fresh server.

## Prompt 130: SEO and AI-search audit (read-only)

- Audit only, no files changed (this entry was added with Prompt 131). The findings led to Prompt 131.

## Prompt 131: SEO fixes from the audit

- **Social image:** app/opengraph-image.tsx (1200×630, prerendered): "French Properly." in Fraunces and "Learn French properly, from A1 to C2" in Inter, on the site's cream, ink and terracotta. The fonts are WOFF files in assets/fonts (ImageResponse can't read WOFF2), with their OFL licences.
- **Open Graph:** lib/seo.ts `openGraph()` and `pageMetadata()` merge each page's values onto siteName, locale and the image (Next.js replaces the parent's openGraph). The layout's twitter block is now only the card type, so X shows each page's own title. A test fails if any page sets openGraph directly.
- **Structured data** (lib/seo.ts, components/json-ld.tsx, "<" escaped):
  - Lessons: LearningResource (was Course), part of their level's Course; free only for A1 and A2.
  - Level pages: Course with the lessons as parts.
  - Reading texts: LearningResource in French; free only for free texts.
  - /pricing: FAQPage, built from the same list the page shows (the FAQ is now a data list in the page).
  - BreadcrumbList on lessons, reading texts and verb pages.
- **Canonicals:** home, /lessons, the level pages, /pricing, /practice and the legal pages, plus /conjugation, /placement, /reading and /tenses moved to `pageMetadata()`.
- **/lessons description:** "French lessons for English speakers in six CEFR levels, A1 to C2, with vocab tables and exercises. A1 and A2 are free." (owner's choice).
- **Sitemap dates:** lastModified is the day each source file last changed, from lib/generated/content-dates.json (scripts/build-content-dates.ts: a hash per file; a changed file takes its last commit date, or today if uncommitted or without git). It runs in prebuild, because Vercel builds have no git history. Listing pages take the latest date of what they list. lib/lessons.ts and lib/reading.ts gained `lessonSourcePath` and `readingSourcePath`.
- **llms.txt:** one count, "105 Free Lessons".
- **Tests:** npm run test:seo (lib/seo.test.ts, scripts/content-dates.test.ts), now part of test:content.
- **Not changed:** the /pricing FAQ still says "all 80+ introductory lessons" (customer-facing wording, now also in the FAQPage data).
- **Check set (full checks):** all pass except test:progress, where two batching tests (progress-import, progress-store) fail on code this change doesn't touch: they expect at most two batches of 200, and the progress index (unchanged here) now has more than 400 entries. Not fixed, as it's outside this prompt. eslint on the changed files reports one existing error in app/pricing/page.tsx (`Date.now()` in the pricing slot), not from this change.

## Prompt 132: lesson previews, free sample lessons, paywall markup

- **Small fixes:** the /pricing FAQ says "all 105 introductory lessons" (lib/seo.test.ts now checks it against the A1 and A2 count). The two progress batching tests (progress-import, progress-store) expect `batchSizes(ALL_LESSONS.length)` (lib/progress-test-fakes.ts) instead of two batches. The /pricing ESLint error is fixed: the request-time clock is read in `requestOffer()`, outside render. app/review/page.tsx has the same `Date.now()` lint error; not changed (outside this prompt).
- **Preview** (lib/lesson-preview.ts, pure): the intro, any recap section ("What you already know", "What you've learned"), then the first teaching section with its examples; vocab tables and "A few new words" sections are left out. `loadLessonPreview()` (lib/lessons.ts) returns that MDX only, with no vocab or exercise data. Signed out or unpaid: components/lesson-body.tsx renders the preview, then the existing sign-in or paywall panel; "unknown" access still shows only "Couldn't check your access". With access, the full lesson renders as before, its locked part wrapped in `.lesson-locked`.
- **Preview word counts** (rendered text, Example sentences and translations included, samples excluded): B1 min 70, median 146 (58 lessons); B2 min 123, median 236 (58); C1 min 171, median 280 (56); C2 min 196, median 311 (45).
- **Previews under 150 words (32):**
  - B1 (29): agreeing-disagreeing 126, careers-and-job-hunting 135, cause-and-consequence 143, cinema-and-books 129, conditionnel-present 80, culture-french-republic 105, culture-regional-cuisine 132, demonstrative-pronouns 70, double-object-pronouns 140, dreams-and-ambitions 125, expressing-doubt-certainty 113, food-and-cooking 122, formal-email 126, housing-and-renting 143, indefinite-pronouns 115, interrogative-lequel 141, job-interview 121, making-a-complaint 136, passive-voice-intro 119, plus-que-parfait 143, possessive-pronouns 103, presenting-an-argument 135, relationships 136, reviewing-a-film-or-book 121, subjonctif-necessity 146, technology-and-internet 145, telling-an-anecdote 131, time-connectors 105, travel-problems 128.
  - B2 (3): false-friends 123, science-and-research 141, social-issues 140.
- **Paywall markup:** paid lessons' LearningResource has `isAccessibleForFree: false` and `hasPart` (WebPageElement, `isAccessibleForFree: false`, `cssSelector: ".lesson-locked"`); free lessons have no hasPart. The class wraps the unlock panel (no access) or the rest of the lesson and the exercises (access).
- **Sample lessons** (lib/free-levels.ts `SAMPLE_LESSONS`, `isFreeLesson`): b1-expressing-opinions, b2-nuancing-opinions, c1-passe-simple, c2-advanced-false-friends. Prerendered in full like A1 and A2, in their normal course position, marked free. validate:content checks there is exactly one at each of B1, B2, C1 and C2. Their review cards stay paid (daily review is a paid feature).
- **Wording:** level pages show the "Free sample" badge and "Try a free sample lesson: <title> →"; the free pricing card adds "Plus one free sample lesson at B1, B2, C1 and C2" (second bullet).
- **Content bug found by the preview:** c1-culture-satire-and-humour and c1-irony-and-understatement had `\"` inside an `<Example en="…">` attribute, which MDX can't parse, so both pages failed at request time for paid learners too. Changed to curly quotes. lib/lesson-preview.test.ts (in test:seo) now compiles every lesson, and every paid preview and its two parts.
- **Tests:** test:gating (now run with type stripping, sharing lib/lesson-preview.ts): for every locked lesson, signed out, the preview and the paywall markup are in the HTML, and the locked markers (En résumé or first paragraph after the preview, the first text after the preview, an exercise answer, a vocab respelling) are absent from HTML, RSC, prefetch and segment responses, prerendered files and .next/static; no exercises section; markers that also occur in any public preview are skipped. Samples return everything and are marked free; level pages show the badge and link; the pricing bullets include the new one. test:no-supabase-env checks the B1 preview is shown and locked content isn't. scripts/review-bundle.test.ts treats sample-lesson card text as public and still checks every other paid card.
- **Check set (full checks):** all pass. Two suites ran twice: test:gating (the first run found the MDX bug above, plus test-side false positives) and test:no-supabase-env (its first result wasn't captured, and its markers needed updating for the preview). test:checkout failed once on the gate's statement order (access.test.ts); the order was fixed and that file re-run passes. test:reading ran inside test:content; check:sql includes test:sql. A final build ran after the last code change.

## Paid lesson preview trim, lesson-specific paywall copy, button label, and fade

- **Preview content** (`lib/lesson-preview.ts`, `lib/lessons.ts`): `splitLessonBody()` now cuts right after the first `<Example />` of the first teaching section (or its first non-vocab paragraph/table when that section has no `<Example />`), moving the rest of the first teaching section into `.lesson-locked`. `previewSource()` drops `"## What you already know"` and `"## What you've learned"` recaps alongside `"## A few new words"` and `<VocabTable />`, leaving only the `"By the end of this lesson…"` objective and the start of the first teaching section (plus the page's header intro and `"Before this lesson"` block). `upcomingSectionHeadings()` returns up to 3 non-boilerplate teaching headings immediately after the previewed section.
- **Paywall and sign-in copy** (`components/paywall-panel.tsx`, `components/sign-in-panel.tsx`, `components/lesson-body.tsx`): on paid lessons only (reading pages unchanged), `PaywallPanel` replaces its `<h2>` with `"The rest of this lesson covers: <headings>"`, drops `"You've finished the free levels. Bravo! We hope A1 and A2 were useful."` while keeping the founding offer / yearly / soon sentence, and sets the buy button label prefix to `"Keep learning"` (`"Keep learning for $8"`). `SignInPanel` shows `"The rest of this lesson covers: <headings>"` below its `"Sign in with Google to read this lesson"` heading.
- **Soft fade** (`components/lesson-body.tsx`): `<LessonPreview>` renders a `pointer-events-none` gradient overlay (`h-24 bg-gradient-to-t from-background via-background/70 to-transparent`) inside `article.relative`, preserving layout height and keeping all preview HTML intact.
- **Preview word counts** (rendered preview text, 217 paid lessons excluding samples): B1 min 40, median 77, max 179 (58); B2 min 44, median 99, max 204 (58); C1 min 51, median 121, max 222 (56); C2 min 58, median 143, max 272 (45); 64 previews under 80 words.
- **Checks:** `npx tsc --noEmit`, `npm run validate:content` (326 lessons), `npm run test:seo` (23/23), `npm run test:known-paths` (5/5), `npx next build --webpack` (582 pages), and `npm run test:gating` (all checks passed across 217 gated lessons, 105 free lessons, 4 samples, and reading pages) all pass. `scripts/test-gating.mjs` and `scripts/progress-action-http.mjs` were updated for the shorter preview marker window / new copy and webpack server-reference manifest path normalization.

## Prompt 135: the agentic workflow (analysis, doc only)

- **New:** docs/agentic-workflow.md. It covers the project as it stands (326 lessons, 110 reading texts, features, payments, checks, the review backlog), how prompts run now, the roles, six prompt types, the steps of one prompt, which checks gate which change, where parallel work is safe, recommended changes in priority order, and a prompt template.
- **Findings:** docs/project-state.md is stale (dated 14 November: it still calls the site free and says C2 is planned). The repo doesn't record whether the subscription go-live checklist (docs/plans/subscription.md section 11) has been done, and the founding offer ends on 31 December. CLAUDE.md is about 6,900 words and loads in full for every prompt. The check sets are typed out by hand.
- **Numbering:** the entry above has no prompt number, and commit 7462552 (SEO crawlability, /tenses SSR) has no log entry. This entry assumes those were Prompts 133 and 134.
- **No code, content or tests changed**, so no check set was run.

## Prompt 136: plan for "Common mistakes" and "Dialogues" (plan only)

- **New:** docs/plans/mistakes-and-dialogues.md. 37 free mistake pages and 48 dialogues (8 per level; 18 free, 30 paid proposed), with overlap verdicts, page shapes, gating, SEO, batches, tests and 14 open questions.
- **Overlap:** checked against lesson warning callouts, lesson dialogue openings, false-friend vocab and reading metadata (not a full read of every lesson; each batch reads the linked lesson first). Page 26 (*tu me manques*) is flagged against c1/tricky-prepositions.
- **Found:** the exercise player saves every attempt through progressStore (synced for signed-in users), so both sections need a `record={false}` option to write nothing to Supabase.
- **No code, content or tests changed**, so no check set was run. Speaker names and lesson slugs in the plan were checked against content/ by script.

## Prompt 137: "Common mistakes" and "Dialogues" built, mistake batch M1

- **Built:** /mistakes, /dialogues and /dialogues/<level>/<slug>, loaders, validators, dialogue gate (free orders 1 to 3, 4-line preview on paid), "Hide text", per-speaker voices and "Play whole dialogue", `record={false}` on the exercise player, More menu links, two pricing bullets, SEO, sitemap, known-paths, content-dates, llms.txt line, `check:repeats`, `build:section-ids`, `test:sections`.
- **Content:** 10 mistake pages (plan batch M1: 2, 3, 6, 7, 11, 24, 25, 26, 27, 28). No dialogues yet.
- **Don't deploy yet:** the pricing bullets and the Dialogues menu link describe content that doesn't exist.
- **Paid gating** was checked once with the two test fixtures built into the site, then removed.
- **Not fixed (not from this work):** test:reading's leak scan flags the glossary word *la directrice* (reading-a1-le-menu-de-la-cantine) in the public page of c2/advanced-false-friends. `npm run lint` has errors in older files and lines.
- e2e/reading.spec.ts expected the "Lessons" menu link to go to /pricing; corrected to /lessons.

## Prompt 138: batch 1 fixes, so mistake pages can deploy without dialogues

- **Hidden until a dialogue exists:** More-menu link, both pricing bullets, every /dialogues path (404), sitemap. One flag from lib/generated/known-paths.json. Gating and menu tests cover both states.
- **Leak scan:** "la directrice" failed on the last commit (7462552) too. A glossary entry of one or two words (article not counted) now counts only as part of a list: 3 of one text's entries, French and English, in one file. Longer entries, sentences and prompts count alone.
- **Lint:** 24 errors and 12 warnings on the last commit and on the tree; none new.
- **Header:** "Lessons" points to /lessons (to /pricing before commit 7462552); batch 1 didn't change it.
- **Audit reports:** docs/all-data.md's changes were glosses from earlier lesson edits, so it was reverted. audit:content wasn't run again.
- **Paid dialogues:** 4-line preview with the lesson preview's fade; new paywall sentence, tested before and after the switch (scripts/dialogue-offer.test.ts, scripts/render-tsx.ts).
- **lib/access.test.ts:** lib/dialogue-access.ts added to the list of access check call sites.
- **Full check set:** all pass except lint's older errors.

## Prompt 139: plan for "Dictation" and "Thematic vocabulary" (plan only)

- **New:** docs/plans/dictation-and-vocab.md. Up to 95 dictations from reading sentences (27 free, 68 paid proposed) and 15 theme pages from existing vocab (1,190 items; 728 from paid lessons), with marking, gating, leak scan, progress, SEO, batches and 11 questions.
- **Dropped:** environment, holidays, time and dates, clothes and shopping, weather themes (mostly one lesson each); kitchen and family merged.
- **Found:** neither feature needs SQL; saving dictation progress to the account would leave 69 of apply_progress's 600-row cap.
- **No code, content or tests changed**, so no check set was run. Counts came from scratchpad scripts.

## Prompt 140: first dialogue batch (D1) and dialogue paywall wording

- **Wording (paid dialogues only):** paywall heading "Hear the rest of this dialogue"; sign-in heading "Sign in with Google to listen to this dialogue" with the owner's text. The price sits on its own line under that text, in the existing wording: "$8 founding price until 31 December", then "Yearly access: $12 a year, plus tax where applicable; it renews automatically until you cancel.", or "A new plan is coming soon.". Lesson and reading panels are unchanged. Tests in scripts/dialogue-offer.test.ts, before and after the switch.
- **Content:** 10 dialogues (A1 1 to 8, A2 1 to 2), listed below. Orders 1 to 3 are free, the rest paid. All are original, with a twist on the plan's situation; questions in English. Added to docs/review-needed.md.
- **Counts (lines, French words):** someone-in-my-seat 26, 197; not-enough-change 26, 196; a-parcel-next-door 26, 222; a-card-for-the-pool 27, 201; is-this-the-right-bus 26, 219; a-present-for-dad 28, 181; a-haircut-on-friday 28, 183; whos-who-in-class 28, 197; see-a-doctor-for-that 28, 239; the-other-train 26, 232.
- **Repeat check:** first run found 10 hits (set phrases such as *Comment vous appelez-vous ?*, *Ce n'est pas grave.*, the names Morvan and Papa, and the title Mme); all reworded, now OK.
- **Build output:** the More-menu link and both pricing bullets now show, /dialogues lists the batch, paid dialogues show 4 lines and the fade with no more text in HTML, RSC, prefetch, segment prefetch or static files (test:gating, test:reading leak scan: 160 site needles).
- **Check set:** all pass, lint has its 24 older errors and 12 warnings (none new). Generated files updated: known-paths, section-published-ids, content-dates.

## Prompt 141: "URL data outside of Suspense" dev error on dialogue and mistake pages

- **Difference found:** none to copy. The reading and lesson pages log the same dev error ("URL data during prerendering or a navigation", `await params` at the top of the page), as do the dialogue and mistake pages. It's a next dev insight only: it never blocks the build, and every route was already prerendered and static.
- **Fix (dialogue and mistake pages only):** the page now renders `<Suspense>` around a child that reads `params`, the pattern in the Next.js "Adopting partial prefetching" guide. No `export const instant = false`, which neither reading nor lessons use. Reading and lesson pages are unchanged and still log the error in dev.
- **next dev:** a free dialogue, a paid dialogue and two mistake pages load (200) with no error in the terminal.
- **Build output:** all dialogue, mistake, reading and lesson routes are in prerender-manifest.json with no revalidate. test:gating now checks this for reading, mistake and dialogue routes too.

## Prompt 141: "URL data outside of Suspense" dev error on dialogue and mistake pages

- **Difference found:** none to copy. The reading and lesson pages log the same dev error ("URL data during prerendering or a navigation", `await params` at the top of the page), as do the dialogue and mistake pages. It's a next dev insight only: it never blocks the build, and every route was already prerendered and static.
- **Fix (dialogue and mistake pages only):** the page now renders `<Suspense>` around a child that reads `params`, the pattern in the Next.js "Adopting partial prefetching" guide. No `export const instant = false`, which neither reading nor lessons use. Reading and lesson pages are unchanged and still log the error in dev.
- **next dev:** a free dialogue, a paid dialogue and two mistake pages load (200) with no error in the terminal.
- **Build output:** all dialogue, mistake, reading and lesson routes are in prerender-manifest.json with no revalidate. test:gating now checks this for reading, mistake and dialogue routes too.

## Prompt 142: Suspense fix for lesson, reading, level and verb pages

- **Changed:** app/lessons/[level]/[slug]/page.tsx, app/reading/[level]/[slug]/page.tsx, app/lessons/[level]/page.tsx and app/conjugation/[slug]/page.tsx. Each default export is now a sync wrapper with `<Suspense>` around an inner async view that awaits `params`, as in the dialogue page. Page content, previews, paywall, JSON-LD and access are unchanged.
- **Dev check:** a free, a paid and a sample lesson, a free and a paid reading text, level pages and verb pages all load (200) with no "URL data during prerendering" error. Before the level and verb fix, those two routes logged it.
- **Tests:** all pass except lint (24 errors, the same count without this change, none in these files) and test:progress-e2e (1 failure, reading.spec.ts:78, which expects no premium text in the signed-out HTML but the first sentence is the public preview).

## Prompt 143: e2e/reading.spec.ts:78 failure

- **Cause:** not this change. On the last commit (changes stashed, flag-on build) the test fails with the same assertion. The reading preview (first 2 paragraphs of a premium text, 7462552, 2026-12-12) made the test's sentence public; the spec wasn't updated.
- **Changed (e2e/reading.spec.ts):** PREMIUM_SENTENCE is now a sentence from paragraph 3 of le-dernier-passage, so the test proves the locked part is hidden; test name says "preview". With that test fixed, the next serial test ran and also failed on the last commit: the desktop-header test expected the Lessons link to be /pricing (nav says /lessons); fixed to /lessons.
- **Results:** test:progress-e2e 34 passed; build, test:gating and test:reading pass.

## Prompt 144: dictation and vocabulary decisions recorded; mistake batch M2

- **Plan (docs/plans/dictation-and-vocab.md, section 6):** your 11 decisions recorded, no code. Seven themes still qualify under rule 9: town-and-directions, food-and-cooking (eating-out merged in), people-and-feelings, phone-email-and-letters, hobbies-and-culture, travel-and-transport (needs a few new words), health-and-body (needs about 15 new words). Dropped: home, work, school, eating-out as its own page, and the four all-paid themes. Free-word counts are my own approximate grouping of A1 and A2 lessons.
- **Content:** 10 mistake pages (plan batch M2: 21, 31, 33, 37, 14, 5, 8, 9, 10, 12) in content/mistakes/. 20 pages now.
- **Counts (words, examples, self-check):** four-ways-to-leave 532, 7, 6; same-sound-different-word 565, 7, 5; capitals-and-punctuation 508, 8, 5; false-friends-at-the-table 480, 7, 5; questions-ending-in-a-preposition 467, 8, 6; avoir-where-english-says-be 540, 8, 6; the-preposition-english-doesnt-have 511, 8, 6; the-wrong-preposition 574, 8, 6; english-in 552, 8, 5; describing-with-and-in 568, 7, 6.
- **Repeat check:** first run 21 hits (shared sentences, 7-word runs, the names Français and Monsieur); all reworded, now OK.
- **Generated files updated:** section-published-ids, known-paths, content-dates. docs/review-needed.md has an entry per page.
- **Checks:** validate:content, test:content, test:checker, test:reading, test:seo, test:known-paths, test:sections, test:gating, tsc and build pass. Lint: 24 errors and 12 warnings, none new.

## Prompt 145: fixes to four mistake pages

- **false-friends-at-the-table:** marmelade now described as *marmelade d'oranges* (the citrus preserve) that can also mean very soft cooked fruit (*marmelade de pommes*); no more *confiture d'orange* for marmalade. Examples and self-check didn't use it.
- **questions-ending-in-a-preposition:** the "always" claim replaced by "French doesn't strand a preposition (*Qui tu sors avec ?* is wrong)", plus a near miss on spoken *Tu es pour ou contre ?* and *Il est parti avec.* Self-check unchanged and still consistent.
- **describing-with-and-in:** *avec les yeux bleus* is "heard in speech", *aux yeux bleus* the usual form.
- **capitals-and-punctuation:** one line on Quebec and the spaces before ? ! ;.
- docs/review-needed.md entries updated. Checks: check:repeats, validate:content, test:sections, test:seo.

## Prompt 146: mistake batch M3

- **Content:** 10 mistake pages (plan batch M3: 15, 16, 17, 18, 19, 20, 22, 23, 1, 4) in content/mistakes/. 30 pages now. No code changes.
- **Counts (words, examples, self-check):** same-word-two-genders 523, 8, 5; one-gender-for-any-person 484, 8, 5; what-would-means 438, 7, 5; what-could-means 478, 8, 5; ing-forms 468, 8, 5; it-takes-time 529, 8, 5; make-someone-happy 431, 8, 5; bring-and-take 451, 8, 5; go-back-or-give-back 446, 8, 5; jour-journee-an-annee 448, 8, 5.
- **Repeat check:** first run 18 hits (shared sentences, shared 7-word runs, repeated lesson-link phrasing); all reworded in the new pages only, now OK.
- **Link fix:** mistake pages render no custom MDX components, so the six pages that first used LessonLink now use plain text; the page itself links to the lesson.
- **Generated files updated:** section-published-ids, known-paths, content-dates. docs/review-needed.md has an entry per page; the plan marks M3 done.

## Prompt 147: mistake batch M4

- **Content:** the last 7 mistake pages (plan batch M4: 29, 32, 34, 35, 36, 13, 30) in content/mistakes/. 37 pages now. No code changes.
- **Counts (words, examples, self-check):** final-letters-you-do-say 464, 7, 5; the-silent-h-that-blocks 428, 8, 5; er-e-ez 442, 8, 5; words-that-can-embarrass-you 480, 7, 5; false-friend-verbs 457, 8, 5; false-friends-around-town 464, 8, 5; also-even-only 485, 8, 5.
- **Repeat check:** first run 26 hits (shared sentences, shared word runs, two names, repeated lesson-link phrasing); all reworded in the new pages only, now OK.
- **Generated files updated:** section-published-ids, known-paths, content-dates. docs/review-needed.md has an entry per page; the plan marks M4 done.
- **Noted, not fixed:** c2-advanced-false-friends credits b2-false-friends with *achever*, which is in b2-passive-voice.

## Prompt 150: four fixes after mistake batch M4

- **also-even-only:** the "can't borrow the English 'Also, …'" sentence replaced by the owner's wording on sentence-initial *aussi* ("so, therefore", with inversion; use En plus or De plus). The redundant next sentences were folded into one pointer to the C1 style lesson. Self-check unchanged and consistent.
- **false-friend-verbs:** the *achever* "rare sense" sentence replaced by "Achever also means 'to finish someone off', for example a wounded animal."
- **false-friends-around-town:** lesson link changed from c2-advanced-false-friends to a1-places-in-town.
- **c2-advanced-false-friends:** the recap now credits b2-passive-voice for *achever*; the other four words still point to b2-false-friends.
- docs/review-needed.md entries updated. Checks: check:repeats, validate:content, test:sections, test:seo.

## Prompt 151: also-even-only sentence rewording

- **also-even-only:** the sentence on sentence-initial *aussi* reworded ("Put first in a sentence, *aussi* changes meaning: in careful writing it signals a consequence, like English "so", and the subject comes after the verb (*Aussi a-t-il refusé*, so he refused). To open a sentence with "Also, …", say *En plus* or *De plus*."). The sentence after it is unchanged. check:repeats now OK with no further rewording.
- docs/review-needed.md entry updated. Checks: check:repeats, validate:content, test:sections.

## Prompt 152: dialogue batch D2

- **Content:** 10 dialogues (plan batch D2: A2 3 to 8, B1 1 to 4) in content/dialogues/a2 and b1. 20 dialogues now. No code changes.
- **Free and paid:** A2 3 free (2 existing + no-receipt) and 5 paid; B1 3 free and 1 paid. A1 stays 3 free, 5 paid.
- **Counts (lines, French words, vocab, questions):** no-receipt 28, 278, 14, 5; moving-the-appointment 29, 271, 14, 5; that-isnt-what-i-ordered 28, 284, 14, 5; two-bikes-till-six 29, 318, 14, 5; the-worst-move-ever 30, 344, 14, 5; water-on-the-floor 29, 325, 14, 5; would-you-do-the-washing-up 34, 453, 14, 6; cancelling-the-contract 33, 399, 14, 6; the-card-in-the-machine 33, 407, 14, 6; an-eight-year-gap 34, 456, 15, 6.
- **B1 questions:** the prompt said 5, but lib/dialogues.ts requires exactly 6 at B1 (QUESTIONS_AT), so B1 dialogues have 6, in English.
- **Repeat check:** first run 32 hits (shared short sentences, a repeated question phrase, three names); all reworded in the new dialogues only, now OK.
- **Generated files updated:** section-published-ids, known-paths, content-dates. docs/review-needed.md has an entry per dialogue; the plan marks D2 done.

## Prompt 153: four line fixes in batch 2 dialogues
- would-you-do-the-washing-up: "Si c'est avant onze heures, ça m'embêterait un peu." became "Avant onze heures, ça m'embêterait un peu."; "On te la rendrait quand tu partirais, si tout va bien." became "On te la rend quand tu pars, si tout est en bon état."
- cancelling-the-contract: "pour que le mois commence maintenant" became "pour que le préavis commence dès maintenant"; the dialogue is set in France (euros), so "par courriel" became "par e-mail" in the line, the vocab entry (un e-mail, uhn ee-MEL) and the question explanation.
- docs/review-needed.md updated to match. No question depended on the changed wording.

## Prompt 154: dialogue batch 3 (B1 5–8, B2 1–6)
- **Written (10, content only):** B1 first-session, can-you-swap-saturday, the-estimate, the-surprise-that-isnt (all paid, 36 lines, 6 English questions); B2 under-the-sink, you-keep-cutting-me-off, twelve-more-euros (free), the-old-dog, cancelled-at-gate-12, dogs-at-the-office (paid; 36–37 lines, 6 French questions). 14 vocab entries each.
- **Free/paid:** A1 3/5, A2 3/5, B1 3/5, B2 3/3, C1 0/0, C2 0/0.
- **Repeat check:** 14 hits on the first run, all reworded in the new dialogues only (shared short sentences, one name per hit: Mathis, Lucas, Anaïs, "Les"). Final: OK.
- **test:reading failure, fixed:** two paid vocab entries (*un plan de secours*, *à condition que*) also appeared on free pages; replaced with *le local à patins* and *défavorable*.
- **Generated files:** section-published-ids, known-paths, content-dates. docs/review-needed.md has an entry per dialogue; the plan marks D3 done.

## Prompt 155: two checks in the batch 3 dialogues
- "le local à patins" is in can-you-swap-saturday (Doriane's conditions line); "défavorable" is in dogs-at-the-office (Ewen's "bon résumé" line). Neither is in a free dialogue's vocab. No vocab change.
- you-keep-cutting-me-off: Tristan's "Moi ? Pas du tout." became "Moi ? Je n'en suis pas sûr." (English "Me? I'm not sure about that.").
- Checks: see the Prompt 155 report. No build or test:reading needed (no vocab change).

## Prompt 156: plan for the TCF speaking section (plan only)
- **New:** docs/plans/tcf.md (TCF Tâche 2 and Tâche 3: format, keep and drop, French check of both source files, lesson overlap, pages and simulator, free and preview split, leak checks, header, proposed pricing bullet, batches, 14 open questions, design per page).
- **Found in the sources:** French errors to leave behind (listed in the plan, section 3); the source has no Tâche 3 model answers, so they must be written new.
- No content or code changed; no checks run. Waiting for approval.

## Prompt 157: TCF decisions recorded; batch 1
- **docs/plans/tcf.md:** section 11 is now the 14 decisions; URL table (one plan at /tcf/plan) and batches (12 Tâche 3 models, hidden until launch) updated to match.
- **CLAUDE.md:** new TCF section.
- **New code:** lib/tcf.ts (types, loaders, checks), lib/tcf-gate.ts, lib/tcf-access.ts, lib/tcf-gate.test.ts. No content, pages or links.
- **Changed:** scripts/validate-content.ts (TCF check), package.json (test added to test:content).

## Prompt 158: TCF batch 2 (hidden until launch)
- **Launch switch:** TCF_LAUNCHED (lib/tcf.ts), off. While off, a production build answers 404 for /tcf URLs (through lib/generated/known-paths.json), with no sitemap entry, link or TCF text; next dev shows the pages. TCF_LAUNCH_TEST=1 builds the launched state for npm run test:tcf-gating.
- **Content (free):** content/tcf/: 12 Tâche 2 housing phrases, one vous and tu sentence frame, the "Flat to rent" dialogue.
- **Pages:** /tcf, /tcf/tache-2 and its phrasebook, templates and dialogues (app/tcf/, components/tcf/).
- **Ids and checks:** lib/generated/tcf-published-ids.json (npm run build:tcf-ids), scripts/tcf-bundle.test.ts (in test:content), hidden-state checks in test:gating, new scripts/test-tcf-gating.mjs.
- **Note:** check:repeats doesn't read content/tcf; the same rules were run by a throwaway script (0 hits after fixes).

## Prompt 159: TCF speaking pages under /tcf/speaking
- **URLs:** the pages moved from /tcf and /tcf/tache-2 to /tcf/speaking and /tcf/speaking/tache-2; /tcf is a 307 to /tcf/speaking once launched. Still hidden.
- **Page:** no "Free" badge above the Tâche 2 task page heading.
- **Dialogue:** four changes to "Flat to rent"; the furnished-let claim added to docs/review-needed.md.
- **check:repeats:** now reads content/tcf (TCF pages aren't compared with each other): OK.
- Gate test updated for the /tcf/speaking URLs (approved); tcf-gate 10/10 and test:content pass.

## Prompt 160: TCF batch 3, the Tâche 2 simulator (hidden)
- **Page:** /tcf/speaking/tache-2/simulator: optional warm-up, timer (2:00, then 3:30), situation, examiner's opening line, 6 points, two counters, self-rating checklist, last 5 runs (localStorage fp-tcf-v1 only). The Tâche 2 page's simulator card links to it.
- **Content (free):** scenario "Flat to rent", 5 warm-up items, 8 checklist lines (new kind `checklist`). Published ids updated.
- **Code:** lib/tcf-timer.ts and its test; components/tcf/simulator.tsx, timer.tsx, simulator-storage.ts. The validator now requires 4 to 6 warm-ups and a checklist for each scenario.
- **Outside the prompt's file list, approved:** two edits in lib/tcf-gate.test.ts (simulator removed from the 404 list; one checklist sample in the fixture).
- **check:repeats:** one hit in a warm-up explanation, reworded; then OK.

## Prompt 161: fixes on the Tâche 2 simulator and speaking overview (hidden)
- **Simulator:** the Free badge moved from the page header to the "Flat to rent" run; one divider line removed above the warm-up; Reset now clears the clock, ticks, counters and ratings (saved runs stay); follow-up hint reworded; speech stops on leaving the page.
- **Scenario:** opening line now « Oui, bonjour, je vous écoute. »; point 2 now « Le dépôt de garantie ».
- **Overview:** "What's free" now names the timed simulator run.

## Prompt 162: speaking overview search description
- app/tcf/speaking/page.tsx: the description now names the timed simulator run. Checks: tsc, test:tcf-gating.

## Prompt 163: TCF batch 4, the free Tâche 3 topic (hidden)
- **Content (free):** 12 phrases, one concession frame (formal and neutral), the question and follow-up, one model answer (492 words, follow-up answer 66), 6 checklist lines. No warm-up (not asked for). Published ids updated.
- **Pages:** /tcf/speaking/tache-3 with phrasebook, sentence frames, model answers and simulator (4:30, optional time markers, follow-up button). The overview links to Tâche 3 and to both simulators; "What's free" and its description updated.
- **Code:** Tâche 3 mode in lib/tcf-timer.ts; components/tcf/simulator-t3.tsx and run-results.tsx (checklist, last runs and speech stop, shared with Tâche 2). Runs are saved with their task.
- **Gate test:** the new URLs added; /tcf/speaking/tache-3 taken off its 404 list.
- **check:repeats:** one hit in the model answer, reworded; then OK.

## Prompt 164: fixes to the Tâche 3 frame and model answer
- **Frame (neutral):** two choices reworded so that no combination needs an elision after *que*.
- **Model answer:** lines 10, 13, 18 and 21 (as numbered in the Prompt 163 report). review-needed.md updated.

## Prompt 165: TCF batch 5a, the paid Tâche 2 phrasebook, first half (hidden)
- **Content:** 60 paid phrases (ids tcf-t2-phrase-013 to -072) in content/tcf/t2-conversation-phrases.mdx, in 8 categories. Published ids updated (109).
- **Page:** /tcf/speaking/tache-2/phrasebook: free entries, then the first 6 paid ones faded, then the TCF sign-in panel (signed out) or the paywall (signed in, no access); with access, every paid entry by category with Listen and Slow. Paid part loads after checkTcfAccess, inside Suspense. JSON-LD marks the page free with the locked part as not free.
- **Components:** components/tcf/phrase-list.tsx and paid-phrasebook.tsx; sign-in-panel.tsx gets a `tcf` prop (heading and price line only).
- **Tests:** scripts/tcf-offer.test.ts (in test:sections); test:tcf-gating checks the preview, the panel and that no paid entry beyond it is in HTML, RSC, prefetch or segment prefetch.

## Prompt 166: fixes to TCF batch 5a
- **Phrases:** -014 now *sera libre*; -025 and -028 notes rewritten; -050 is now *Je trouve le loyer un peu élevé pour la surface.*; -040, -023 and -069 set to register both; -040, -069 and -071 notes corrected. review-needed.md updated.
- **Structured data:** the phrasebook page is marked isAccessibleForFree false with the locked part named (components/tcf/meta.ts); test:tcf-gating checks it.
- **Sign-in panel (TCF variant only):** new sentence under the heading; scripts/tcf-offer.test.ts checks it before and after the switch, and that lesson and dialogue panels don't carry it.

## Prompt 167: TCF batch 5b, the paid Tâche 2 phrasebook, second half (hidden)
- **Content:** 55 paid phrases (ids tcf-t2-phrase-073 to -127) in the new content/tcf/t2-theme-phrases.mdx: work and training 9, leisure and sport 9, travel and transport 9, services and shopping 9, health and volunteering 9, useful expressions for any topic 10. Published ids updated (164). Paid phrasebook now has 115 entries.
- **Code:** none; the page lists the new entries after the existing ones, by category. Preview unchanged (-013 to -018). No test file needed a count change.
- **check:repeats:** one hit (-111, matched b2-health-system); reworded to the inverted form; then OK.
- **Docs:** review-needed.md, plans/tcf.md (5b marked done).

## Prompt 168: fixes to TCF batch 5b
- **-076:** "par courriel" is now "par e-mail" (fr and example); note now says courriel is also correct, and more common in Quebec and in official writing.
- **-103:** tu form removed from the note (you use vous with a company). review-needed.md updated.

## Prompt 169: TCF batch 6, the paid Tâche 2 templates and model dialogues (hidden)
- **Content:** 14 paid templates (ids tcf-t2-template-002 to -015, content/tcf/t2-paid-templates.mdx), each with a vous and a tu version, English for every choice and a B2 or C1 label; 5 paid model dialogues (tcf-t2-dialogue-002 to -006, content/tcf/t2-paid-dialogues.mdx) of 27, 29, 27, 29 and 29 lines. Published ids updated (183). All 336 combinations of the templates were generated and checked by script (elision, contractions, tu/vous, a/an) and read.
- **Pages:** templates page = free template, then the sign-in panel or paywall (no paid template, not even a title, for a visitor without access); with access, every frame. Dialogue pages for the paid slugs: setting, first 4 lines with the fade, then the panel; with access, the whole dialogue. Both pages are marked not free with the locked part named. The dialogue list already showed paid titles.
- **Components:** template-section.tsx, paid-templates.tsx, paid-dialogue.tsx (new); frames.tsx gets a `slow` prop (one Slow switch per page, not per template).
- **Tests:** scripts/tcf-offer.test.ts (granted sees every template and line; signed-out and unpaid see the preview only), scripts/tcf-bundle.test.ts (paid templates and dialogues are needles), scripts/test-tcf-gating.mjs (markers, leak checks in HTML, RSC, prefetch and segments, fade, panel, JSON-LD).
- **check:repeats:** 5 hits (7 lines), reworded in the overlapping words only; then OK. The leak scan found one template option (*Pour ma part*) also in the free Tâche 3 pages; it became *Quant à moi*. Lint still 24 errors and 3 warnings, all old.
- **Docs:** review-needed.md, plans/tcf.md (batch 6 marked done).

## Prompt 170: fixes to TCF batch 6
- **Templates:** 009 choice *De mon côté* (English "For my part"); 013 frames now *me décrire concrètement {1}*, with new {1} choices and English "Could you describe {1} in concrete terms?". Combination check re-run: 336 sentences, no real problem.
- **Dialogues:** -002 line 5 (first week of October); -003 line 1 (Aurélien Delcourt; Paul is used elsewhere); -004 line 17 (*On ne peut pas venir aux cours sans réservation*); -005 line 17 (*planning*); -006 lines 2, 27 and 28.
- **Docs:** review-needed.md updated.

## Prompt 171: TCF batch 7a, the first 17 paid Tâche 2 scenarios (hidden)
- **Content:** 17 paid scenarios (ids tcf-t2-scenario-002 to -018, content/tcf/t2-paid-scenarios.mdx): 12 with vous, 5 with tu; housing 2, work 2, training 2, leisure 2, services 2, travel 3, health and childcare 2, volunteering 2. Each has an English and a French title, situation, role, register, 6 points, the examiner's opening line and, for 5 of them, a model dialogue link. 70 warm-up items (tcf-t2-warmup-006 to -075, content/tcf/t2-paid-warmups.mdx), 4 or 5 per scenario. Published ids updated (270).
- **lib/tcf.ts:** a scenario may have `titleFr` and `model` (a Tâche 2 dialogue slug, checked).
- **Pages and components:** the simulator page shows the free run, then `PaidScenarios` inside Suspense after the access check: locked English titles and the TCF panel or paywall without access; with access, a picker (list and Random button) and each run with its warm-up, timer, points, counters, checklist and saving (runs record the scenario id). New: scenario-run.tsx, scenario-picker.tsx, paid-scenarios.tsx; simulator.tsx gets a `titles` prop so past runs are named. The page is now marked not free in its structured data.
- **Tests:** tcf-bundle (French title, role, situation, points, opening and warm-up prompts and explanations are needles), tcf-offer (a granted visitor opens every scenario; the picker; signed-out, unpaid and unknown visitors), test-tcf-gating (no paid scenario text in HTML, RSC, prefetch or any segment prefetch; titles locked; panel order; JSON-LD).
- **check:repeats:** 18 hits (openings « Que puis-je faire pour vous ? » and « En quoi puis-je vous aider ? », and explanation sentences); reworded in the overlapping words only; then OK.
- **Docs:** review-needed.md, plans/tcf.md (7a marked done).

## Prompt 172: fixes to TCF batch 7a
- **Warm-ups:** -003, -004 and -011 register items now go from the jargon form to the plain one (*suite à* to *à la suite de*; *revenir vers vous* to *rappeler* or *recontacter*; *au niveau de* to *Pour le prix*), each explained as a register choice, not a correction. -013: *déplacé lundi* removed from the accepted answers, with the reason in the explanation.
- **Openings:** -014 is now *Oui, allô ? Salut ! Ça va ?*; -015 is now *Cabinet de kinésithérapie, bonjour. Je vous écoute.*
- **Page:** the number in "Full access adds N more scenarios" already comes from the data (the count of paid titles), so nothing changed in components/tcf/paid-scenarios.tsx.
- **Docs:** review-needed.md updated.

## Prompt 173: TCF batch 7b, the other 18 paid Tâche 2 scenarios (hidden)
- **Content:** 18 paid scenarios (ids tcf-t2-scenario-019 to -036, appended to content/tcf/t2-paid-scenarios.mdx): 12 with vous (babysitter, cooking class as a gift, hiking club, concert tickets, caterer, group meal, dog kennel, removal company, driving school, hotel weekend, car hire, campsite) and 6 with tu (friend's trip, friend's new job, colleague's dance class, friend's bike, friend's language exchange, friend's online course). 90 warm-up items (tcf-t2-warmup-076 to -165, appended to content/tcf/t2-paid-warmups.mdx): 5 per scenario, with every accepted answer. The existing 17 scenarios and 70 warm-ups are byte-for-byte unchanged. No scenario has a model link (none of the 6 model dialogues matches).
- **Rules from 7a:** openings name the business or greet casually; two register items only (*au niveau de* to *pour*, *revenir vers vous* to *je vous rappellerai*), both labelled as register; keys accept only answers with the prompt's meaning; error items are real English-speaker mistakes; every tu scenario uses tu throughout.
- **checkAnswer:** every accepted answer returns correct; every wrong sentence in an error-correction item returns incorrect; strictAccents is set where an answer has a/à, ou/où, resté or intéressé.
- **Tests:** tcf-offer (35 scenarios: 24 vous, 11 tu), tcf-bundle (35), test-tcf-gating (35 scenarios, at least 160 warm-ups). lib/generated/tcf-published-ids.json has 108 more ids (378 in all).
- **check:repeats:** first run 13 hits (the names *Marché*, *Port*, *Pins*, *Les*, and explanation sentences); business names and explanations reworded; then OK.
- **Docs:** review-needed.md, plans/tcf.md (7b marked done).

## Prompt 174: fixes to TCF batch 7b
- **Warm-ups (content/tcf/t2-paid-warmups.mdx):** -117, -154 and -160 have new explanations; -159 now lists « Combien de personnes viennent chaque semaine ? » first and « … viennent-elles … » second, with a new explanation. Answers of -117, -154 and -160 are unchanged.
- **checkAnswer:** every answer correct; the wrong sentences of -117, -154 and -159 incorrect; « … viennent-ils … » incorrect.
- **Docs:** review-needed.md (-159 entry updated, new Prompt 174 entry).


## Prompt 175: TCF batch 8a, the paid Tâche 3 phrasebook and templates (hidden)
- **Content:** 71 paid Tâche 3 phrases (ids tcf-t3-phrase-013 to -083, content/tcf/t3-paid-phrases.mdx) in 14 categories: Subjunctive 7, Gerund (gérondif) 5, Conditional 7, Connectors and structure 8, Taking a position and nuancing it 8, Examples and justification 6, Opening and concluding 6, then seven topics (work and careers 4, education 3, technology and AI 4, society and community 3, environment and consumption 4, health and well-being 3, culture and media 3). Each has French, English, level, register, example and, for 53 of them, a note. 6 paid templates (tcf-t3-template-002 to -007, content/tcf/t3-paid-templates.mdx), each with a Formal and a Neutral version and English for every choice.
- **lib/tcf.ts:** a phrase's `register` may also be "formal" or "neutral" (Tâche 3 phrases say how formal they are; Tâche 2 keeps vous, tu, both).
- **Components and pages:** `PaidPhrasebook` and `PaidTemplates` take a `task` (default 2). The two Tâche 3 pages now follow the Tâche 2 pages: free entries or free template, the first 6 paid phrases faded (phrasebook only), then the TCF sign-in panel or the paywall; with access, everything grouped by category, with Listen and one Slow switch per page. Both pages are marked not free, with `.lesson-locked` named. components/tcf/meta.ts needed no change.
- **Tests:** tcf-offer (granted sees all 71 entries and 6 templates; signed-out and unpaid see 6 faded entries or no template; every one of the 294 template combinations is filled and checked), tcf-bundle (paid T3 text is a needle outside the 6-entry preview), test-tcf-gating (no paid T3 phrase beyond the preview and no paid T3 template in HTML, RSC, prefetch or any segment prefetch; fade, panel, order, JSON-LD).
- **check:repeats:** 9 hits, reworded in the overlapping words only; then OK. lib/generated/tcf-published-ids.json now has 455 ids.
- **Docs:** review-needed.md, plans/tcf.md (8a marked done).
- **Checks:** check:repeats OK; validate:content OK; tcf-offer 40 of 40; test:content passes (7 min 13 s); tsc clean; build OK; test:tcf-gating 234 passed, 0 failed (4 minutes, so no split into test:tcf-gating-2). Lint: 24 errors and 3 warnings, all old.


## Prompt 176: fixes to TCF batch 8a
- **t3-paid-phrases.mdx:** 022 fr « Ayant vécu dans les deux endroits, je peux comparer. » (was « En ayant vécu… »), example « Ayant travaillé dans une petite et dans une grande entreprise… », new note; 032 English « On one hand, …, on the other, … » and example English « On one hand, these tools save time; on the other, they can make us dependent. ».
- **t3-paid-templates.mdx:** -005 formal {2} « la vie quotidienne se transforme » ("daily life changes"); -006 neutral « et voici ce que j'en pense » ("and here's what I think about it").
- **Docs:** review-needed.md updated.


## Prompt 177: TCF batch 8b (paid Tâche 3 prompts and model answers, hidden)
- **Content (new):** t3-paid-prompts.mdx (6 prompts, tcf-t3-prompt-002 to -007, each with a follow-up) and t3-paid-dialogues.mdx (6 model answers, tcf-t3-dialogue-002 to -007; line 1 is the question, the monologue is 456 to 475 words, the follow-up answer 62 to 79). Positions: 002 for, 003 against, 004 nuanced, 005 for, 006 against switching off all notifications, 007 nuanced (yes, with three conditions).
- **Components and pages:** paid-dialogue.tsx (task prop), scenario-picker.tsx (kind "question"), new paid-prompts.tsx, simulator-t3.tsx (titles for the last runs), the T3 simulator page, the model answers list (Free and Locked badges, titles only) and the model page (4-line preview, then the panel).
- **Tests:** tcf-offer (52 of 52), tcf-bundle (paid T3 lines and follow-ups are needles; English titles public), test-tcf-gating (paid questions, follow-ups and model lines absent from HTML, RSC, prefetch and segment prefetch; Locked x6; panel; JSON-LD).
- **check:repeats:** 3 hits, reworded in the overlapping words only; then OK. tcf-published-ids.json now has 467 ids.
- **Docs:** review-needed.md, plans/tcf.md (8b marked done; no warm-ups for T3 prompts were requested or written).
- **Checks:** check:repeats OK; validate:content OK; tcf-offer 52 of 52; build OK; test:content passes; tsc clean; test:tcf-gating 354 passed, 0 failed (4 minutes, no split). Lint: 24 errors and 3 warnings, all old.


## Prompt 178: fixes to TCF batch 8b
- **t3-paid-dialogues.mdx:** -004 line 5 « Grâce à cette application, elle est devenue plus autonome. » and line 19 « c'est à nous de la définir. »; -005 line 13 « on peut acheter presque tout d'occasion, sauf ce qui touche à la sécurité », line 16 « cette patience est souvent récompensée. », line 17 « elle consomme moins de ressources »; -006 line 9 « **Je ne défends pas pour autant l'inverse** : … y mettre fin. ». English updated to match.
- **Docs:** review-needed.md (two items removed or changed, one note added).


## Prompt 179: TCF batch 8c (last five paid Tâche 3 prompts and model answers, hidden)
- **Content (appended; the 6 earlier prompts and models are unchanged, git shows 192 insertions and no deletions):** t3-paid-prompts.mdx (tcf-t3-prompt-008 to -012) and t3-paid-dialogues.mdx (tcf-t3-dialogue-008 to -012): fewer cars in town centres (for), changing career midway (nuanced), news from social media (against), who benefits from volunteering (for: society), culture on demand (nuanced). Monologues 503 to 530 words, follow-up answers 62 to 73.
- **Tests (counts only):** tcf-offer (11 prompts and models, 11 locked titles, "adds 11 more questions"), tcf-bundle (11 and 11), test-tcf-gating (11 paid prompts and models, 11 locked titles on the list and the simulator).
- **check:repeats:** 1 hit (English « in a newspaper or on the radio »), reworded to « At a newspaper or a radio station »; then OK. tcf-published-ids.json now has 477 ids.
- **Docs:** review-needed.md, plans/tcf.md (8c marked done; 8d and 8e not needed).
- **Checks:** check:repeats OK; validate:content OK; tcf-offer 52 of 52; tsc clean; build OK; test:content passes (leak scan 1,814 paid TCF needles); test:tcf-gating 434 passed, 0 failed (4 min 20 s, no split). Lint: 24 errors and 3 warnings, all old.

## Prompt 180: fixes for TCF batch 8c
- **Dialogues:** -010 line 2 « on me demande si » to « vous me demandez si » (EN: "you're asking me whether"); -011 line 16 EN only, « On the other hand, » to « Also, »; -012 line 2 « l'un contre l'autre » to « l'un plutôt que l'autre » (EN "over the other"); -012 line 8 « garde vingt livres numériques à lire sans ouvrir le suivant » to « a vingt livres numériques en attente et n'en ouvre aucun » (EN "has twenty e-books waiting and doesn't open any of them").
- **Plan rows:** in HEAD the row was « 8c, 8d, 8e | The other 11 Tâche 3 models (4, 4, 3) ». Prompt 179 turned it into « 8c (done) » plus « 8d, 8e | Not needed ». The combined 20-day plan was never 8d: it is row 8f, which Prompt 179 did not touch. Now 8f is marked pending, and the 8d, 8e row says it excludes the plan.
- **review-needed.md:** removed the items for the cut lines (shopkeepers, music example, « sans rougir »); added a note for the changes above.
- **Checks:** check:repeats OK; validate:content OK; tcf-offer 52 of 52; build OK; test:content 27 of 27 pass (leak scan included); test:tcf-gating 434 passed, 0 failed.

## Prompt 181: TCF batch 8f (the combined 20-day plan, hidden)
- **Content:** content/tcf/plan-days.mdx (tcf-plan-001 to -020; 4 phases of 5 days; every step is "N min: text" with a link; all premium, so days 1 to 3 are the preview).
- **Page:** app/tcf/speaking/plan/page.tsx; components/tcf/paid-plan.tsx (access check, preview, panel), plan-list.tsx (client: checkboxes, progress line, Clear ticks), plan-steps.ts (step parser); simulator-storage.ts gained planDaysOf, setPlanDay, clearPlanDays (key fp-tcf-v1, every read and write in try/catch). Overview card now links to the plan. lib/tcf.ts: TCF_PLAN and the plan in tcfPaths().
- **Tests:** tcf-offer (plan content, granted and not-free renders, ticks), tcf-bundle (plan needles), test-tcf-gating (plan page).
- **Docs:** plans/tcf.md (8f done), review-needed.md.
- **check:repeats:** OK, no hits. The first gating run found two day titles equal to public page text (day 4 « Tâche 3: giving your opinion », day 9 « Stating your position »); renamed to « Opinions in Tâche 3 » and « Taking a stand in Tâche 3 ».
- **Checks:** check:repeats OK; validate:content OK; tcf-offer 62 of 62; tsc clean; build OK; test:content 9 suites, 0 failed (1,913 paid TCF needles); test:tcf-gating 462 passed, 0 failed; lint 24 errors, 3 warnings (old). Production build: /tcf/speaking/plan is 404; next dev: 200.

## Prompt 182: TCF batch 9 (links and wording behind the launch switch; the section stays hidden)
- **Switch:** lib/tcf-launch.ts is the one line `export const TCF_LAUNCHED = false;` (no imports); lib/tcf.ts re-exports it. The old TCF_LAUNCH_TEST env is gone (a client component can't read it); test:tcf-gating now flips the file for its launched build and puts it back (also on Ctrl+C).
- **Header:** components/site-nav.tsx. MoreMenu became DropMenu (label, optional `wide`, per-link `exact`), used for More and TCF. Desktop row: Lessons, Reading, Conjugation, TCF, Pricing, More, account. Mobile: a "TCF" group after Conjugation. Both render only when TCF_LAUNCHED.
- **Pages:** app/pricing/page.tsx (the two bullets; the paid one after the dialogue bullet), app/page.tsx (fifth card), app/lessons/[level]/page.tsx (one line, C1 only, in the header after the sample-lesson link), both Tâche hubs (a "20-day plan" card; no "Coming soon" was left on either).
- **Not done (blocked):** the line in c1-exam-oral-presentation and c1-exam-written-tasks. The lesson MDX components come from components/mdx.tsx (mdxComponents), which isn't on the allowed list, so components/tcf/tcf-link.tsx was not created.
- **Tests:** tcf-bundle (switch file is the bare constant; header, home, pricing and level code never import lib/tcf; no client chunk holds lib/tcf.ts code or any TCF content text; with the switch off no chunk names /tcf); test-tcf-gating (launched: header, mobile group, pricing, home, C1 page, 200s, hub cards; then the hidden state on its own server: no /tcf or TCF in any page, RSC or prefetch, header links as before, no /tcf in sitemap or known-paths).
- **Docs:** plans/tcf.md (Format source, batch 9 row), review-needed.md.
- **Checks:** check:repeats OK; validate:content OK; tcf-offer 62 of 62; tcf-bundle 11 pass, 1 skipped (launched-only); tsc clean; build OK; test:content 84 pass (second run 32 of 33, 1 skipped); test:tcf-gating 556 passed, 0 failed; lint 24 errors, 3 warnings (old).


## Prompt 183: TCF batch 9 decisions (the section stays hidden)
- **Done:** (1) C1 lesson links dropped, recorded in docs/plans/tcf.md (batch 9 row and item 11); no tcf-link component. (2) Home: the TCF card is now a full-width strip below the four-card grid, outside it (app/page.tsx; grid class and the four cards unchanged). (3) Header: the desktop row and menu button switch at lg instead of md when TCF_LAUNCHED is true; both full class sets are written out in a `BP` constant in components/site-nav.tsx. (4) Privacy: one gated sentence in section 5 of app/privacy/page.tsx; the "Last updated" date is untouched. (5) docs/plans/tcf.md: mobile placement now "after Conjugation, matching the desktop order"; batch 9 marked done.
- **Tests:** test:tcf-gating now builds the current commit (git archive HEAD) and compares html and RSC of 21 pages to the hidden build, ignoring build ids, asset links and scripts (html), module ids (RSC), the founder countdown, OG image hashes and empty streaming blocks; launched state checks the strip, the privacy sentence and the lg classes. tcf-bundle checks the privacy page imports only lib/tcf-launch.
- **Checks:** all passed (see the reply); lint 24 errors, 3 warnings.

## Prompt 184: TCF batch 10, pre-launch checks (the section stays hidden; report only)
- **Changed:** docs/plans/tcf.md (§7 "four links"; batch 10 marked done; new §13 Launch checklist), docs/review-needed.md, this log. Two components were edited temporarily for the leak test and put back by hand (git diff on both: empty). lib/tcf-launch.ts untouched: `TCF_LAUNCHED = false`.
- **Clean build, hidden:** every TCF URL (13 pages and 18 dialogue and model slugs) answers 404; no /tcf in the sitemap or known-paths; /, /pricing, /privacy, /lessons, /lessons/c1 and a free lesson return 200 with no "/tcf" and no "TCF speaking prep"; no server errors.
- **Checks:** check:repeats, validate:content, tcf-offer 62/62, tcf-bundle 11 pass 1 skipped, CLI test files 21/21, test:checker 49/49, tsc, build, test:content 32 pass 1 skipped (1,124 s) all pass; lint 24 errors, 3 warnings (old). test:tcf-gating did not pass on the clean files: 612 passed, 1 failed (hidden: /lessons/c1/exam-oral-presentation, HTML differs from the baseline at the lesson preview, a Suspense placeholder on one side). It failed in 3 of 4 runs and passed in the run with leak B; nothing TCF-related. Left unfixed. Run times 1,710 s, 1,671 s, 1,248 s, 723 s.
- **Leak test:** a 7th visitor phrase (tcf-t2-phrase-019 and tcf-t3-phrase-019 named) and a 4th plan day (day 4 text named) were both caught.
- **Read-through:** 497 content entries in 22 files read in full; app/ and components/ strings scanned. Findings are in the reply, not fixed.

## Prompt 185: TCF batch 11 (gating split, French and English fixes, five scenarios aligned; the section stays hidden)
- **Gating:** the previous-commit comparison left test:tcf-gating for the new test:tcf-gating-2 (scripts/test-tcf-gating-2.mjs). It builds the working tree and git HEAD, then compares 21 pages by visible text (Playwright Chromium, document.body.innerText after the text stops changing, countdown masked) and by masked RSC data; raw HTML is no longer compared. Proof: three clean runs passed (5m33s, 4m56s, 5m32s); a deliberate "TEST" on app/privacy/page.tsx failed and named /privacy; reverted, git diff empty. test:tcf-gating alone: 19m09s, 570 passed.
- **Content (items 4 to 10, 12 to 20):** warm-ups 154, 138, 136, 149 and free 002; phrase-076, -026, -029, -030 notes; "email" in English fields; T3 dialogue and prompt English (011, 003, free 001); T2 dialogue-004 line; scenario-008 and -011 openings, -013 title.
- **Held:** item 11 (category rename) would need scripts/tcf-offer.test.ts line 325, which wasn't on the list. Reverted to « Gerund (gérondif) » and noted in review-needed.md.
- **Scenarios aligned to their models:** 002, 006, 009, 012, 014 (title, role, situation, opening, points); warm-ups 007, 050, 058 changed to match.
- **Docs:** CLAUDE.md (one TCF-tests line), plans/tcf.md (step 5, row 10), review-needed.md, this log.
- **Checks:** check:repeats (3 hits fixed: two openings, one place name), validate:content, tcf-offer 62/62, tcf-bundle 11 pass 1 skipped, CLI 21/21, test:checker 49/49, tsc, build, test:content, test:tcf-gating, test:tcf-gating-2 all pass; lint 24 errors, 3 warnings.

## Prompt 186: TCF batch 12 (review fixes, English UI wording, levels plan; the section stays hidden)
- **Content:** warm-ups 149 (explanation, extra answer « J'ai très hâte d'essayer ce cours. »), 154 (the two exact answers), 058 (answer was still « billets du festival »: fixed to « Les cadeaux pour ma sœur… achetés »); scenario 014 (sister), 009 (situation), 002 and 006 (points without comma), 012 (role "travel agent"); category « Gérondif and participle phrases » on tcf-t3-phrase-020 to -024 and scripts/tcf-offer.test.ts line 325.
- **UI:** plan description, "What's free" text, "Related lessons", capitals after the colon (two hub headings, two overview cards, two phrasebook headings), "Locked" badge on the Tâche 2 dialogue list (same as Tâche 3), housing wording (pricing TCF_FREE_FEATURE, TCF sign-in sentence). Assertions in scripts/tcf-offer.test.ts and scripts/test-tcf-gating.mjs updated for the changed strings.
- **Docs:** docs/plans/levels.md (new; build after the TCF launch), plans/tcf.md, review-needed.md.
- **Checks:** all pass (see the reply); lint 24 errors, 3 warnings.

## Prompt 187: TCF batch 13 (three small fixes; the section stays hidden)
- **Done:** scenario 014 situation ("visit someone in Lyon") and warm-up 058 (mon amie); warm-up 149 extra answer removed; home TCF card says "Two topics are free." (app/page.tsx, HOME_CARD in scripts/test-tcf-gating.mjs). review-needed.md: sister/friend note removed.
- **Checks:** see the reply.

## Prompt 188: TCF batch 14 (seven French and English fixes; the section stays hidden)
- **Done:** T3 dialogues 004, 007, 008, 010 (paid), 001 (free, two lines) and phrase-034 note changed as specified; review-needed.md updated.
- **Checks:** see the reply.

## Prompt 189: TCF batch 15 (five fixes; the section stays hidden)
- **Done:** plan day 4 first task, scenario 036 and 008 points, five English openings keep French business names, phrase-078 English. review-needed.md updated.
- **Checks:** see the reply.

## Prompt 190: TCF batch 16 (six wording fixes; the section stays hidden)
- **Done:** plan-006 task, T2 dialogue-003, T3 template-004 gap (both frames), scenario-010 point, T3 dialogue-006 (en revoyant), phrase-008 example. review-needed.md updated.
- **Checks:** see the reply.

## Prompt 191: TCF launch (switch on, 23 December 2026)
- **Done:** TCF_LAUNCHED set to true; build:known-paths and build:tcf-ids run (tcf ids unchanged, 497); privacy "Last updated" now 23 December 2026 (build:content-dates updated content-dates.json). test:tcf-gating sets the switch for each build (hidden first, then launched) and restores true at the end, on Ctrl+C and on exit. test:tcf-gating-2 builds the working tree and the HEAD copy with the switch false, masks the privacy date, restores the switch and rebuilds. lib/tcf-gate.test.ts expects the switch on. CLAUDE.md TCF status line; tcf.md launch checklist (step 1 removed, 2 to 6 done, 7 and 8 open); review-needed.md note that the TCF entries stay open after launch.
- **Checks:** all pass (see the reply); lint 24 errors, 3 warnings, all old. Production check: /tcf 307 to /tcf/speaking, 30 TCF URLs 200, all in the sitemap.
