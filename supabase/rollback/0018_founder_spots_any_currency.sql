-- rollback/0018_founder_spots_any_currency.sql
-- Restores 0005's get_founder_spots_left(), which counts only active purchases with an amount at
-- most founder_price_cents (the bug 0018 fixed: amounts in other currencies weren't counted).
-- Deletes no rows. Safe to run more than once.

begin;

create or replace function public.get_founder_spots_left(p_product text default 'lessons')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap int;
  v_founder_price int;
  v_taken bigint;
begin
  select ps.founder_cap, ps.founder_price_cents
    into v_cap, v_founder_price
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
     and p.amount <= v_founder_price;

  return case when v_cap - v_taken::int > 0 then v_cap - v_taken::int else 0 end;
end;
$$;

comment on function public.get_founder_spots_left(text) is null;

revoke all on function public.get_founder_spots_left(text) from public, anon, authenticated, service_role;
grant execute on function public.get_founder_spots_left(text) to authenticated, anon;

commit;
