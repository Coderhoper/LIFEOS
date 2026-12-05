-- Keep new ATLAS accounts free of the founder's contribution plan and trading preferences.
create or replace function public.seed_stage5_investments(p_user_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_user_id is null then return; end if;
 insert into public.integration_status(user_id,integration,status)
 values(p_user_id,'market_data','not_configured')
 on conflict(user_id,integration) do nothing;
end; $$;

create or replace function public.seed_trading_defaults(p_user_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_user_id is null then return; end if;
 -- Market instruments are generic catalogue entries; trading strategies are user preferences.
 insert into public.trading_instruments(user_id,symbol,base_currency,quote_currency,contract_size,pip_size)
 values
  (p_user_id,'XAUUSD','USD','USD',100,0.01),
  (p_user_id,'EURUSD','EUR','USD',100000,0.0001),
  (p_user_id,'GBPUSD','GBP','USD',100000,0.0001)
 on conflict(user_id,symbol) do nothing;
end; $$;

-- Empty allocation targets are valid until a user configures their own 100% plan.
create or replace function public.check_target_allocation_total()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $
declare
 v_user_id uuid := coalesce(new.user_id,old.user_id);
 v_total numeric(7,2);
 v_count integer;
begin
 select count(*),coalesce(sum(target_pct),0) into v_count,v_total
 from public.target_allocations where user_id=v_user_id;
 if v_count=0 then return null; end if;
 if v_total<>100 then
  raise exception 'Target allocation percentages must total 100; current total is %',v_total using errcode='23514';
 end if;
 return null;
end; $;

-- Remove only exact legacy founder defaults from non-owner accounts.
with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.contribution_targets t using non_owner n
where t.user_id=n.id and t.name='Personal investment contributions'
 and t.target_amount=10000 and t.currency='USD'
 and t.start_date=date '2026-12-01' and t.deadline=date '2028-12-31';

with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.contribution_plans p using non_owner n
where p.user_id=n.id and p.name='Salary contribution plan'
 and p.source='salary' and p.planned_amount=5000 and p.currency='KES'
 and p.frequency='monthly' and p.start_date=date '2026-12-01';

with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.trading_strategies s using non_owner n
where s.user_id=n.id and s.name='Candle Range Theory (CRT)';

with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.target_allocations a using non_owner n
where a.user_id=n.id and (
 (a.asset_class='nse_equity' and a.target_pct=30) or
 (a.asset_class='intl_equity' and a.target_pct=30) or
 (a.asset_class='etf' and a.target_pct=20) or
 (a.asset_class='money_market' and a.target_pct=10) or
 (a.asset_class='t_bill' and a.target_pct=10)
);
