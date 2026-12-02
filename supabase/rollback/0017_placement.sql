-- rollback/0017_placement.sql
-- Undoes migration 0017: removes the placement test's two profile columns, their checks and the
-- column grant. WARNING: saved placement results are deleted with the columns (learners can take the
-- test again; a result kept in a browser is not affected). Safe to run more than once.

begin;

do $$
begin
  if pg_catalog.to_regclass('public.profiles') is not null then
    if exists (select 1 from pg_catalog.pg_attribute where attrelid = 'public.profiles'::regclass and attname = 'placement_level' and not attisdropped) then
      revoke update (placement_level, placement_taken_at) on table public.profiles from authenticated;
    end if;
    alter table public.profiles drop constraint if exists profiles_placement_pair_check;
    alter table public.profiles drop constraint if exists profiles_placement_level_check;
    alter table public.profiles drop column if exists placement_taken_at;
    alter table public.profiles drop column if exists placement_level;
  end if;
end;
$$;

commit;
