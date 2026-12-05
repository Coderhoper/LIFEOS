-- Correct the performance curve to add each month's contributions once,
-- then compute the running principal balance.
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
monthly_contributions as (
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
    and c.status='confirmed'
    and c.contribution_date >= m.month
    and c.contribution_date < (m.month + interval '1 month')::date
  group by m.month
),
cumulative as (
  select month,
    sum(monthly_contributions) over (order by month rows between unbounded preceding and current row)::numeric(20,4) as cumulative_contributions
  from monthly_contributions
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

grant select on public.v_investment_performance_curve to authenticated;
