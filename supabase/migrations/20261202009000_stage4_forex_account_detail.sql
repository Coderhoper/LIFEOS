create or replace view public.v_trading_account_balances
with (security_invoker = true) as
with latest as (
  select distinct on (user_id, account_id) user_id, account_id, balance
  from public.v_forex_equity_curve
  order by user_id, account_id, event_date desc
), realised as (
  select t.user_id, t.account_id,
    sum(t.net_pl * public.fn_rate(t.quote_currency, a.currency, (t.closed_at at time zone 'Africa/Nairobi')::date))::numeric(18, 4) as realised_pl
  from public.forex_trades t
  join public.trading_accounts a on a.user_id = t.user_id and a.id = t.account_id
  where t.user_id = auth.uid() and t.status = 'closed'
  group by t.user_id, t.account_id
)
select a.user_id, a.id as account_id, a.name, a.broker, a.masked_identifier, a.account_type,
  a.currency, coalesce(l.balance, a.initial_balance)::numeric(18, 4) as balance,
  coalesce(a.reported_equity, l.balance, a.initial_balance)::numeric(18, 4) as equity,
  a.margin_used,
  a.reported_equity is not null as equity_reported,
  a.is_active,
  coalesce(r.realised_pl, 0)::numeric(18, 4) as realised_pl
from public.trading_accounts a
left join latest l on l.user_id = a.user_id and l.account_id = a.id
left join realised r on r.user_id = a.user_id and r.account_id = a.id
where a.user_id = auth.uid();
