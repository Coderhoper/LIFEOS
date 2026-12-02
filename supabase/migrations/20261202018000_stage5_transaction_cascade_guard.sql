create or replace function public.guard_investment_transaction_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  if current_setting('lifeos.investment_rpc', true) is distinct from 'on' then
    raise exception 'Investment transactions are managed through investment RPCs'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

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
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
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
