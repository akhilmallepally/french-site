-- 0017_placement.sql
-- The placement test's result (/placement, Prompt 97): two columns on the learner's own profile.
--   placement_level     'A1', 'A2', 'B1', 'B2' or 'C1+' (shown as "C1 or above")
--   placement_taken_at  when the test was taken
-- Both are set together or both left empty. Written by the savePlacementAction server action with
-- the learner's own session client: the existing "profiles: update own" policy (0003) limits it to
-- their own row, and a column grant lets authenticated update these two columns and nothing else new.
-- No new table, function or policy.
--
-- Safe to run more than once. Run after 0001 to 0016. One transaction: nothing changes if it stops.
-- Undo: supabase/rollback/0017_placement.sql (drops the two columns and their results).

begin;

do $$
begin
  if pg_catalog.to_regclass('public.profiles') is null then
    raise exception '0017: run migrations 0001 to 0016 first (public.profiles is missing). Nothing was changed.';
  end if;
end;
$$;

alter table public.profiles add column if not exists placement_level text;
alter table public.profiles add column if not exists placement_taken_at timestamptz;

alter table public.profiles drop constraint if exists profiles_placement_level_check;
alter table public.profiles add constraint profiles_placement_level_check
  check (placement_level is null or placement_level in ('A1', 'A2', 'B1', 'B2', 'C1+'));

alter table public.profiles drop constraint if exists profiles_placement_pair_check;
alter table public.profiles add constraint profiles_placement_pair_check
  check ((placement_level is null) = (placement_taken_at is null));

comment on column public.profiles.placement_level is 'Placement test result: A1, A2, B1, B2 or C1+ ("C1 or above"). Null until taken while signed in, or saved after signing in.';
comment on column public.profiles.placement_taken_at is 'When the placement test was taken. Set together with placement_level.';

-- The learner's own row only (RLS policy "profiles: update own", 0003).
grant update (placement_level, placement_taken_at) on table public.profiles to authenticated;

commit;
