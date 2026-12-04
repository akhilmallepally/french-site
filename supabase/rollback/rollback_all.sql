-- rollback_all.sql
-- WARNING: THIS DELETES USER DATA. It drops every table, policy, trigger and function created by
-- supabase/migrations/0001 to 0018, including all profiles (with their placement results), learner progress, writing-task records,
-- daily-review cards, subscriptions and their payments, purchases, unmatched payment events, and pricing. To undo only the progress
-- sync, use rollback/0006_progress_sync.sql; to undo only the daily review, rollback/0008_review_cards.sql.
-- It does not touch auth.users: accounts stay, but lose their profile, progress, and entitlements.
-- There is no undo. Export anything you need first.

begin;

-- Founder spots in any currency (0018): it replaces get_founder_spots_left(), dropped with 0005 below.

-- Placement result (0017): its two columns go with public.profiles below.

-- Progress run counts (0015) and no per-question writes (0016): the column goes with lesson_progress
-- below, and apply_progress() is dropped with the progress sync (0006).

-- Provider cancellations (0014)
drop table if exists public.provider_cancellations;

-- No grace after a cancellation (0013): it replaces has_access(), dropped below.

-- Subscription price (0012): its column and check go with pricing_settings below.

-- Subscription webhooks (0011): its column and checks go with the tables below.

-- Subscriptions (0010)
drop function if exists public.has_access(text, timestamptz);
drop table if exists public.subscription_payments;
drop table if exists public.subscriptions;

-- Founder deadline (0009)
drop trigger if exists pricing_settings_guard_founder_deadline on public.pricing_settings;
drop function if exists public.guard_founder_deadline();

-- Daily review (0008)
drop function if exists public.apply_review(jsonb);
drop table if exists public.review_cards;

-- Service-role grants and unmatched payment events (0007)
drop function if exists public.find_user_id_by_email(text);
drop table if exists public.unmatched_payment_events;

-- Payments (0005)
drop function if exists public.get_founder_spots_left(text);
drop table if exists public.purchases;
drop table if exists public.pricing_settings;

drop function if exists public.touch_last_active();

-- Progress sync (0006)
drop function if exists public.apply_progress(jsonb);
drop table if exists public.writing_task_progress;

-- Progress tables first (policies and triggers are dropped with their tables). lesson_scores is
-- gone after 0006; "if exists" covers a database where 0006 never ran.
drop table if exists public.saved_vocab;
drop table if exists public.lesson_scores;
drop table if exists public.exercise_results;
drop table if exists public.lesson_progress;

-- Then the sign-up trigger, its function and profiles.
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop table if exists public.profiles;

-- Last, the shared updated_at function (no table uses it any more).
drop function if exists public.set_updated_at();

commit;
