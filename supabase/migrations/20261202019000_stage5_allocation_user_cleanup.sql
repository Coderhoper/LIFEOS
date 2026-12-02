create or replace function public.check_target_allocation_total()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := coalesce(new.user_id, old.user_id);
  v_total numeric(7, 2);
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.user_id) then
    return null;
  end if;
  select coalesce(sum(target_pct), 0) into v_total
  from public.target_allocations where user_id = v_user_id;
  if v_total <> 100 then
    raise exception 'Target allocation percentages must total 100; current total is %', v_total
      using errcode = '23514';
  end if;
  return null;
end;
$$;
