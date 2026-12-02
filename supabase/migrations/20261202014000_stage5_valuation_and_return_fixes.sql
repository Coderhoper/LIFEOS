create policy investment_valuations_insert on public.investment_valuations
for insert with check (user_id = auth.uid());
create policy investment_valuations_update on public.investment_valuations
for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy investment_valuations_delete on public.investment_valuations
for delete using (user_id = auth.uid());
grant insert, update, delete on public.investment_valuations to authenticated;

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
  if not exists (
    select 1 from public.investment_accounts a
    where a.user_id = new.user_id and a.id = new.investment_account_id and a.is_active
  ) then
    raise exception 'Active investment account not found' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

create trigger investment_transaction_reference_owner
before insert or update on public.investment_transactions
for each row execute function public.guard_investment_reference_ownership();

create or replace function public.guard_investment_buy_reversal_order()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status = 'confirmed' and new.status = 'reversed'
    and old.transaction_type = 'buy'
    and exists (
      select 1 from public.investment_transactions later
      where later.user_id = old.user_id
        and later.investment_account_id = old.investment_account_id
        and later.investment_asset_id = old.investment_asset_id
        and later.status = 'confirmed' and later.transaction_type = 'sell'
        and (later.transaction_date, later.created_at, later.id) > (old.transaction_date, old.created_at, old.id)
    ) then
    raise exception 'Reverse later sells before reversing this purchase' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger investment_transactions_reversal_order
before update on public.investment_transactions
for each row execute function public.guard_investment_buy_reversal_order();

create or replace view public.v_investment_realised_gains
with (security_invoker = true) as
with recursive tx_rows as (
  select t.user_id, t.investment_account_id, t.investment_asset_id, t.id, t.transaction_type,
    t.transaction_date, t.created_at, t.quantity, t.base_amount, t.fee_base_amount, t.tax_base_amount,
    row_number() over (
      partition by t.user_id, t.investment_account_id, t.investment_asset_id
      order by t.transaction_date, t.created_at, t.id
    ) as rn
  from public.investment_transactions t
  where t.user_id = auth.uid() and t.status = 'confirmed' and t.transaction_type in ('buy', 'sell')
), position_walk(user_id, investment_account_id, investment_asset_id, rn, quantity_held, cost_basis, realised_gain) as (
  select t.user_id, t.investment_account_id, t.investment_asset_id, t.rn,
    case when t.transaction_type = 'buy' then t.quantity else -t.quantity end,
    case when t.transaction_type = 'buy' then t.base_amount + t.fee_base_amount + t.tax_base_amount else 0 end,
    case when t.transaction_type = 'sell' then t.base_amount - t.fee_base_amount - t.tax_base_amount else 0 end
  from tx_rows t where t.rn = 1
  union all
  select t.user_id, t.investment_account_id, t.investment_asset_id, t.rn,
    w.quantity_held + case when t.transaction_type = 'buy' then t.quantity else -t.quantity end,
    case when t.transaction_type = 'buy'
      then w.cost_basis + t.base_amount + t.fee_base_amount + t.tax_base_amount
      else w.cost_basis - t.quantity * w.cost_basis / nullif(w.quantity_held, 0) end,
    w.realised_gain + case when t.transaction_type = 'sell'
      then t.base_amount - t.fee_base_amount - t.tax_base_amount - t.quantity * w.cost_basis / nullif(w.quantity_held, 0)
      else 0 end
  from position_walk w
  join tx_rows t on t.user_id = w.user_id and t.investment_account_id = w.investment_account_id
    and t.investment_asset_id = w.investment_asset_id and t.rn = w.rn + 1
), final_positions as (
  select distinct on (w.user_id, w.investment_account_id, w.investment_asset_id)
    w.user_id, w.investment_account_id, w.investment_asset_id, w.quantity_held, w.cost_basis, w.realised_gain
  from position_walk w
  order by w.user_id, w.investment_account_id, w.investment_asset_id, w.rn desc
)
select f.user_id, f.investment_account_id, f.investment_asset_id,
  f.quantity_held::numeric(24, 10) as quantity_held,
  f.cost_basis::numeric(20, 4) as cost_basis_base,
  f.realised_gain::numeric(20, 4) as realised_gain_base
from final_positions f;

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
  from public.v_investment_latest_valuation v group by v.user_id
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

grant select on public.v_investment_realised_gains to authenticated;
