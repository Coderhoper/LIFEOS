alter table public.investment_transactions
  add column transfer_group_id uuid;

create index investment_transactions_transfer_group_idx
  on public.investment_transactions(user_id, transfer_group_id)
  where transfer_group_id is not null;

create or replace function public.guard_investment_reference_ownership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'Cannot change another user''s investment record' using errcode = '42501';
  end if;
  if new.document_id is not null and not exists (
    select 1 from public.documents d where d.id = new.document_id and d.user_id = new.user_id
  ) then
    raise exception 'Document must belong to the same user' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' and not exists (
    select 1 from public.investment_accounts a
    where a.user_id = new.user_id and a.id = new.investment_account_id and a.is_active
  ) then
    raise exception 'Active investment account not found' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

create or replace function public.rpc_set_target_allocations(p_allocations jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_unique_count integer;
  v_total numeric(7, 2);
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if jsonb_typeof(p_allocations) <> 'array' then
    raise exception 'Allocations must be provided as an array' using errcode = '22023';
  end if;
  select count(*), count(distinct item->>'asset_class'),
    coalesce(sum((item->>'target_pct')::numeric), 0)
  into v_count, v_unique_count, v_total
  from jsonb_array_elements(p_allocations) as entries(item);
  if v_count = 0 or v_count <> v_unique_count or v_total <> 100
    or exists (
      select 1 from jsonb_array_elements(p_allocations) as entries(item)
      where (item->>'asset_class') is null or (item->>'target_pct') is null
        or (item->>'target_pct')::numeric < 0 or (item->>'target_pct')::numeric > 100
    ) then
    raise exception 'Allocation targets must be unique, valid, and total exactly 100%%' using errcode = '23514';
  end if;

  delete from public.target_allocations where user_id = auth.uid();
  insert into public.target_allocations(user_id, asset_class, target_pct)
  select auth.uid(), (item->>'asset_class')::public.asset_class, (item->>'target_pct')::numeric
  from jsonb_array_elements(p_allocations) as entries(item);
end;
$$;

create or replace function public.rpc_transfer_between_investment_accounts(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_currency public.currency_code,
  p_transfer_date date default (now() at time zone 'Africa/Nairobi')::date,
  p_reference text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id uuid := gen_random_uuid();
  v_from_id uuid;
  v_to_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_from_account_id = p_to_account_id or p_amount is null or p_amount <= 0 or p_currency is null or p_transfer_date is null then
    raise exception 'Choose two different accounts and enter a positive amount, currency, and date' using errcode = '22023';
  end if;
  perform 1 from public.investment_accounts
  where user_id = auth.uid() and id in (p_from_account_id, p_to_account_id) and is_active
  order by id for update;
  if (select count(*) from public.investment_accounts
      where user_id = auth.uid() and id in (p_from_account_id, p_to_account_id) and is_active) <> 2 then
    raise exception 'Both investment accounts must be active and owned by the current user' using errcode = 'P0002';
  end if;

  perform set_config('lifeos.investment_rpc', 'on', true);
  insert into public.investment_transactions(
    user_id, investment_account_id, transaction_type, transaction_date, amount, currency,
    transfer_group_id, provider_ref, notes
  ) values (
    auth.uid(), p_from_account_id, 'withdrawal', p_transfer_date, p_amount, p_currency,
    v_group_id, 'internal-transfer-' || v_group_id::text,
    concat_ws(E'\n', nullif(btrim(p_reference), ''), nullif(btrim(p_notes), ''), 'Internal investment account transfer')
  ) returning id into v_from_id;
  insert into public.investment_transactions(
    user_id, investment_account_id, transaction_type, transaction_date, amount, currency,
    transfer_group_id, provider_ref, notes
  ) values (
    auth.uid(), p_to_account_id, 'deposit', p_transfer_date, p_amount, p_currency,
    v_group_id, 'internal-transfer-' || v_group_id::text,
    concat_ws(E'\n', nullif(btrim(p_reference), ''), nullif(btrim(p_notes), ''), 'Internal investment account transfer')
  ) returning id into v_to_id;
  perform set_config('lifeos.investment_rpc', 'off', true);
  return jsonb_build_object('transfer_group_id', v_group_id, 'withdrawal_id', v_from_id, 'deposit_id', v_to_id);
exception when others then
  perform set_config('lifeos.investment_rpc', 'off', true);
  raise;
end;
$$;

create or replace function public.rpc_confirm_contribution(
  p_investment_tx_id uuid,
  p_source public.contribution_source,
  p_income_transaction_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx public.investment_transactions%rowtype;
  v_income public.income_transactions%rowtype;
  v_contribution_id uuid;
  v_usd_rate numeric(18, 8);
  v_base_rate numeric(18, 8);
  v_base_currency public.currency_code;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_source = 'forex_withdrawal' then
    raise exception 'Forex contributions must be confirmed through rpc_transfer_to_investment' using errcode = '22023';
  end if;
  select * into v_tx from public.investment_transactions
  where id = p_investment_tx_id and user_id = auth.uid() for update;
  if not found or v_tx.status <> 'confirmed' or v_tx.transaction_type <> 'deposit' then
    raise exception 'Contribution requires a confirmed investment deposit transaction' using errcode = '22023';
  end if;
  if v_tx.transfer_group_id is not null then
    raise exception 'Internal investment transfers are not contributions' using errcode = '22023';
  end if;
  if exists (select 1 from public.investment_contributions where user_id = auth.uid() and investment_tx_id = v_tx.id) then
    raise exception 'This investment deposit has already been counted as a contribution' using errcode = '23505';
  end if;
  if p_source in ('salary', 'software_income', 'freelancing', 'business') then
    if p_income_transaction_id is null then
      raise exception 'A received income transaction is required for this contribution source' using errcode = '22023';
    end if;
    select * into v_income from public.income_transactions
    where id = p_income_transaction_id and user_id = auth.uid() for key share;
    if not found or v_income.stage <> 'received' then
      raise exception 'Contribution sources must reference income already marked received' using errcode = '22023';
    end if;
  elsif p_income_transaction_id is not null then
    raise exception 'Income transaction reference is only valid for an income contribution source' using errcode = '22023';
  end if;
  if coalesce(nullif(btrim(v_tx.verification_reference), ''), '') = '' then
    raise exception 'Contribution deposit must include a verification reference' using errcode = '22023';
  end if;
  select coalesce(s.base_currency, p.base_currency) into v_base_currency
  from public.profiles p left join public.application_settings s on s.user_id = p.user_id
  where p.user_id = auth.uid();
  v_usd_rate := public.fn_rate(v_tx.currency, 'USD', v_tx.transaction_date);
  v_base_rate := public.fn_rate(v_tx.currency, v_base_currency, v_tx.transaction_date);
  insert into public.investment_contributions(
    user_id, investment_tx_id, source, contribution_date, amount, currency, usd_rate,
    amount_usd, base_currency, base_rate, base_amount, income_transaction_id
  ) values (
    auth.uid(), v_tx.id, p_source, v_tx.transaction_date, v_tx.amount, v_tx.currency, v_usd_rate,
    round(v_tx.amount * v_usd_rate, 4), v_base_currency, v_base_rate,
    round(v_tx.amount * v_base_rate, 4), p_income_transaction_id
  ) returning id into v_contribution_id;
  return v_contribution_id;
end;
$$;

create or replace view public.v_portfolio_summary
with (security_invoker = true) as
with current_base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
), contributions as (
  select c.user_id,
    sum(case when c.base_currency = b.currency then c.base_amount
      else round(c.base_amount * public.fn_rate(c.base_currency, b.currency, c.contribution_date), 4) end)::numeric(20, 4) as contribution_base,
    sum(c.amount_usd)::numeric(20, 4) as contribution_usd
  from public.investment_contributions c cross join current_base b
  where c.user_id = auth.uid() and c.status = 'confirmed'
  group by c.user_id
), values_now as (
  select v.user_id, sum(v.current_base_amount)::numeric(20, 4) as market_value
  from public.v_investment_latest_valuation v
  join public.v_investment_positions p
    on p.user_id = v.user_id and p.investment_account_id = v.investment_account_id
      and p.investment_asset_id = v.investment_asset_id
  group by v.user_id
), cost as (
  select sum(p.cost_basis_base)::numeric(20, 4) as cost_basis
  from public.v_investment_positions p
), realised as (
  select sum(p.realised_gain_base)::numeric(20, 4) as realised_gain
  from public.v_investment_realised_gains p
), income as (
  select
    sum(case when t.transaction_type = 'dividend' then t.base_amount - t.fee_base_amount - t.tax_base_amount else 0 end)::numeric(20, 4) as dividends,
    sum(case when t.transaction_type = 'interest' then t.base_amount - t.fee_base_amount - t.tax_base_amount else 0 end)::numeric(20, 4) as interest,
    sum(case when t.transaction_type in ('fee', 'tax') then t.base_amount else 0 end)::numeric(20, 4) as costs
  from public.investment_transactions t
  where t.user_id = auth.uid() and t.status = 'confirmed'
), coverage as (
  select count(*) filter (where v.investment_asset_id is not null)::integer as valued_holdings,
    count(*)::integer as total_holdings
  from public.v_investment_positions p
  left join public.v_investment_latest_valuation v
    on v.investment_account_id = p.investment_account_id and v.investment_asset_id = p.investment_asset_id
)
select auth.uid() as user_id, b.currency,
  coalesce(c.contribution_base, 0)::numeric(20, 4) as contributions_base,
  coalesce(c.contribution_usd, 0)::numeric(20, 4) as contributions_usd,
  coalesce(v.market_value, 0)::numeric(20, 4) as market_value,
  (coalesce(v.market_value, 0) - coalesce(cost.cost_basis, 0))::numeric(20, 4) as unrealised_return,
  coalesce(realised.realised_gain, 0)::numeric(20, 4) as realised_return,
  coalesce(income.dividends, 0)::numeric(20, 4) as dividends,
  coalesce(income.interest, 0)::numeric(20, 4) as interest,
  (coalesce(v.market_value, 0) - coalesce(cost.cost_basis, 0)
    + coalesce(realised.realised_gain, 0) + coalesce(income.dividends, 0)
    + coalesce(income.interest, 0) - coalesce(income.costs, 0))::numeric(20, 4) as total_return,
  coverage.valued_holdings, coverage.total_holdings
from current_base b cross join coverage cross join cost cross join realised cross join income
left join contributions c on c.user_id = auth.uid()
left join values_now v on v.user_id = auth.uid()
where auth.uid() is not null;

create or replace view public.v_net_worth_current
with (security_invoker = true) as
with latest_assets as (
  select distinct on (v.asset_id) v.user_id, v.asset_id, v.current_base_amount as base_amount
  from public.v_asset_valuations_current v
  join public.assets a on a.user_id = v.user_id and a.id = v.asset_id
  where a.linked_investment_account_id is null
  order by v.asset_id, v.valuation_date desc, v.created_at desc
), latest_liabilities as (
  select distinct on (liability_id) user_id, liability_id, current_base_amount as base_amount
  from public.v_liability_valuations_current
  order by liability_id, valuation_date desc, created_at desc
), investment_values as (
  select sum(v.current_base_amount)::numeric(18, 4) as market_value
  from public.v_investment_latest_valuation v
  join public.v_investment_positions p
    on p.user_id = v.user_id and p.investment_account_id = v.investment_account_id
      and p.investment_asset_id = v.investment_asset_id
), totals as (
  select
    (coalesce((select sum(base_amount) from latest_assets), 0)
      + coalesce((select market_value from investment_values), 0))::numeric(18, 4) as total_assets,
    coalesce((select sum(base_amount) from latest_liabilities), 0)::numeric(18, 4) as total_liabilities
)
select auth.uid() as user_id,
  coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency,
  totals.total_assets,
  totals.total_liabilities,
  (totals.total_assets - totals.total_liabilities)::numeric(18, 4) as net_worth
from totals
where auth.uid() is not null;

revoke all on function public.rpc_set_target_allocations(jsonb) from public, anon;
revoke all on function public.rpc_transfer_between_investment_accounts(uuid, uuid, numeric, public.currency_code, date, text, text) from public, anon;
grant execute on function public.rpc_set_target_allocations(jsonb) to authenticated;
grant execute on function public.rpc_transfer_between_investment_accounts(uuid, uuid, numeric, public.currency_code, date, text, text) to authenticated;
grant select on public.v_portfolio_summary, public.v_net_worth_current to authenticated;
