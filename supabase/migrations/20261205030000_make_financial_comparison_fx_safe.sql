-- Keep financial trend views usable when only the inverse FX pair is stored.
-- fn_rate raises when a pair is missing; these views instead use a direct rate,
-- the reciprocal of an inverse rate, or NULL when neither is available.

create or replace view public.v_ai_financial_comparison_monthly
with (security_invoker = true)
as
with current_base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
),
events as (
  select t.user_id,
    date_trunc('month', t.transaction_date)::date as month,
    'Income'::text as category,
    sum(t.base_amount * case
      when t.base_currency = b.currency then 1
      else coalesce(
        (select r.rate from public.exchange_rates r where r.user_id=t.user_id and r.base=t.base_currency and r.quote=b.currency and r.rate_date<=t.transaction_date order by r.rate_date desc limit 1),
        (select 1 / nullif(r.rate,0) from public.exchange_rates r where r.user_id=t.user_id and r.base=b.currency and r.quote=t.base_currency and r.rate_date<=t.transaction_date order by r.rate_date desc limit 1)
      )
    end)::numeric(20,4) as amount,
    b.currency,
    count(*)::integer as record_count
  from public.income_transactions t
  cross join current_base b
  where t.user_id = auth.uid() and t.stage = 'received'
  group by t.user_id, date_trunc('month', t.transaction_date)::date, b.currency

  union all

  select c.user_id,
    date_trunc('month', c.contribution_date)::date,
    'Investment contributions'::text,
    sum(c.base_amount * case
      when c.base_currency = b.currency then 1
      else coalesce(
        (select r.rate from public.exchange_rates r where r.user_id=c.user_id and r.base=c.base_currency and r.quote=b.currency and r.rate_date<=c.contribution_date order by r.rate_date desc limit 1),
        (select 1 / nullif(r.rate,0) from public.exchange_rates r where r.user_id=c.user_id and r.base=b.currency and r.quote=c.base_currency and r.rate_date<=c.contribution_date order by r.rate_date desc limit 1)
      )
    end)::numeric(20,4),
    b.currency,
    count(*)::integer
  from public.investment_contributions c
  cross join current_base b
  where c.user_id = auth.uid() and c.status = 'confirmed'
  group by c.user_id, date_trunc('month', c.contribution_date)::date, b.currency

  union all

  select m.user_id,
    date_trunc('month', m.movement_date)::date,
    'Forex account funding'::text,
    sum(m.amount * case
      when m.currency = b.currency then 1
      else coalesce(
        (select r.rate from public.exchange_rates r where r.user_id=m.user_id and r.base=m.currency and r.quote=b.currency and r.rate_date<=m.movement_date order by r.rate_date desc limit 1),
        (select 1 / nullif(r.rate,0) from public.exchange_rates r where r.user_id=m.user_id and r.base=b.currency and r.quote=m.currency and r.rate_date<=m.movement_date order by r.rate_date desc limit 1)
      )
    end)::numeric(20,4),
    b.currency,
    count(*)::integer
  from public.account_cash_movements m
  join public.trading_accounts a on a.user_id = m.user_id and a.id = m.account_id
  cross join current_base b
  where m.user_id = auth.uid()
    and m.movement_type = 'deposit'
    and m.status = 'confirmed'
  group by m.user_id, date_trunc('month', m.movement_date)::date, b.currency
)
select user_id, month, category, amount, currency, record_count
from events
where user_id = auth.uid();

create or replace view public.v_investment_performance_curve
with (security_invoker = true)
as
with current_base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
),
events as (
  select contribution_date as event_date from public.investment_contributions
  where user_id = auth.uid() and status = 'confirmed'
  union all
  select valuation_date from public.investment_valuations where user_id = auth.uid()
),
bounds as (select date_trunc('month', min(event_date))::date as first_month from events),
months as (
  select generate_series(b.first_month, date_trunc('month', (now() at time zone 'Africa/Nairobi'))::date, interval '1 month')::date as month
  from bounds b where b.first_month is not null
),
contribution_totals as (
  select m.month,
    coalesce(sum(c.base_amount * case
      when c.base_currency = b.currency then 1
      else coalesce(
        (select r.rate from public.exchange_rates r where r.user_id=c.user_id and r.base=c.base_currency and r.quote=b.currency and r.rate_date<=c.contribution_date order by r.rate_date desc limit 1),
        (select 1 / nullif(r.rate,0) from public.exchange_rates r where r.user_id=c.user_id and r.base=b.currency and r.quote=c.base_currency and r.rate_date<=c.contribution_date order by r.rate_date desc limit 1)
      )
    end), 0)::numeric(20,4) as monthly_contributions
  from months m cross join current_base b
  left join public.investment_contributions c on c.user_id=auth.uid()
    and c.status='confirmed' and c.contribution_date < (m.month + interval '1 month')::date
  group by m.month
),
cumulative as (
  select month,
    sum(monthly_contributions) over (order by month rows between unbounded preceding and current row)::numeric(20,4) as cumulative_contributions
  from contribution_totals
),
holdings as (
  select distinct investment_account_id, investment_asset_id
  from public.investment_valuations where user_id=auth.uid()
),
market_values as (
  select m.month,
    sum(latest.base_amount * case
      when latest.base_currency = b.currency then 1
      else coalesce(
        (select r.rate from public.exchange_rates r where r.user_id=auth.uid() and r.base=latest.base_currency and r.quote=b.currency and r.rate_date<=latest.valuation_date order by r.rate_date desc limit 1),
        (select 1 / nullif(r.rate,0) from public.exchange_rates r where r.user_id=auth.uid() and r.base=b.currency and r.quote=latest.base_currency and r.rate_date<=latest.valuation_date order by r.rate_date desc limit 1)
      )
    end)::numeric(20,4) as market_value,
    count(latest.id)::integer as valuation_count
  from months m cross join holdings h cross join current_base b
  left join lateral (
    select v.id,v.base_currency,v.base_amount,v.valuation_date
    from public.investment_valuations v
    where v.user_id=auth.uid() and v.investment_account_id=h.investment_account_id
      and v.investment_asset_id=h.investment_asset_id
      and v.valuation_date < (m.month + interval '1 month')::date
    order by v.valuation_date desc,v.created_at desc limit 1
  ) latest on true
  group by m.month
)
select c.month,c.cumulative_contributions,
  case when coalesce(mv.valuation_count,0)>0 then mv.market_value else null end as market_value,
  case when coalesce(mv.valuation_count,0)>0 then (mv.market_value-c.cumulative_contributions)::numeric(20,4) else null end as profit,
  b.currency
from cumulative c cross join current_base b
left join market_values mv on mv.month=c.month
where auth.uid() is not null
order by c.month;

grant select on public.v_ai_financial_comparison_monthly to authenticated;
grant select on public.v_investment_performance_curve to authenticated;
