-- 0018_founder_spots_any_currency.sql
-- Fix (Prompt 107): 0005's get_founder_spots_left() counted an active purchase as a founder spot
-- only when its amount was at most founder_price_cents. But purchases.amount is in the buyer's own
-- currency (eur, cad…), so a founder purchase paid in another currency (for example 1364 CAD) wasn't
-- counted and the spots left were too high.
--
-- get_founder_spots_left() after this migration: founder_cap minus the active purchases of the
-- product, whatever their amount or currency, leaving out manual records (provider_order_id starting
-- with 'manual-', such as the test accounts' access in docs/db-setup.md); never below 0, and 0 when
-- the product has no active pricing row. Lifetime purchases are only sold at the founder price
-- (app/actions/checkout.ts), so every real active purchase is a founder purchase. A refunded or
-- disputed purchase gives its spot back, as before.
-- Everything else is unchanged: security definer, empty search_path, executable by anon and
-- authenticated only.
--
-- Safe to run more than once. Run after 0001 to 0017. One transaction: nothing changes if it stops.
-- Undo: supabase/rollback/0018_founder_spots_any_currency.sql (restores 0005's amount rule).

begin;

do $$
begin
  if pg_catalog.to_regclass('public.purchases') is null or pg_catalog.to_regclass('public.pricing_settings') is null then
    raise exception '0018: run migrations 0001 to 0017 first (public.purchases or public.pricing_settings is missing). Nothing was changed.';
  end if;
end;
$$;

create or replace function public.get_founder_spots_left(p_product text default 'lessons')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap int;
  v_taken bigint;
begin
  select ps.founder_cap
    into v_cap
    from public.pricing_settings as ps
   where ps.product = p_product
     and ps.is_active = true;

  if not found then
    return 0;
  end if;

  select count(*)
    into v_taken
    from public.purchases as p
   where p.product = p_product
     and p.status = 'active'
     and p.provider_order_id not like 'manual-%';

  return case when v_cap - v_taken::int > 0 then v_cap - v_taken::int else 0 end;
end;
$$;

comment on function public.get_founder_spots_left(text) is 'Founder spots left: founder_cap minus active purchases of the product in any currency, leaving out manual records (provider_order_id like ''manual-%''). 0018.';

revoke all on function public.get_founder_spots_left(text) from public, anon, authenticated, service_role;
grant execute on function public.get_founder_spots_left(text) to authenticated, anon;

commit;
