alter type public.asset_class add value if not exists 'currency';
alter type public.asset_class add value if not exists 'real_estate';
alter type public.asset_class add value if not exists 'intellectual_capital';

-- Budgeting, expense tracking, investment allocation plans, and finance trend views.
-- All user-facing tables are isolated with RLS and owner-scoped policies.

create table public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  budget_month date not null,
  total_limit numeric(18,4) not null check (total_limit > 0),
  currency public.currency_code not null default 'KES',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, budget_month),
  check (extract(day from budget_month) = 1)
);

create table public.budget_category_limits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  budget_id uuid not null,
  category text not null check (length(btrim(category)) between 1 and 80),
  limit_amount numeric(18,4) not null check (limit_amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, budget_id, category),
  foreign key (user_id, budget_id) references public.monthly_budgets(user_id, id) on delete cascade
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  budget_id uuid,
  expense_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  category text not null check (length(btrim(category)) between 1 and 80),
  description text not null check (length(btrim(description)) between 1 and 160),
  merchant text,
  amount numeric(18,4) not null check (amount > 0),
  currency public.currency_code not null default 'KES',
  base_currency public.currency_code not null default 'KES',
  rate_to_base numeric(18,8) not null check (rate_to_base > 0),
  base_amount numeric(18,4) not null check (base_amount > 0),
  payment_method text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, budget_id) references public.monthly_budgets(user_id, id) on delete set null (budget_id)
);

create table public.investment_allocation_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plan_group_id uuid not null,
  asset_class public.asset_class not null,
  amount numeric(18,4) not null check (amount > 0),
  currency public.currency_code not null,
  plan_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  status text not null default 'planned' check (status in ('planned','invested','cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, plan_group_id, asset_class)
);

create index monthly_budgets_user_month_idx on public.monthly_budgets(user_id, budget_month desc);
create index budget_category_limits_budget_idx on public.budget_category_limits(user_id, budget_id);
create index expenses_user_date_idx on public.expenses(user_id, expense_date desc);
create index expenses_user_category_date_idx on public.expenses(user_id, category, expense_date desc);
create index investment_allocation_plans_user_date_idx on public.investment_allocation_plans(user_id, plan_date desc);

create or replace function public.touch_budgeting_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger monthly_budgets_updated
before update on public.monthly_budgets
for each row execute function public.touch_budgeting_updated_at();

create trigger budget_category_limits_updated
before update on public.budget_category_limits
for each row execute function public.touch_budgeting_updated_at();

create trigger expenses_updated
before update on public.expenses
for each row execute function public.touch_budgeting_updated_at();

create trigger investment_allocation_plans_updated
before update on public.investment_allocation_plans
for each row execute function public.touch_budgeting_updated_at();

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'monthly_budgets', 'budget_category_limits', 'expenses', 'investment_allocation_plans'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('alter table public.%I force row level security', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('revoke all on public.%I from anon', table_name);
    execute format('create policy %I_select on public.%I for select to authenticated using ((select auth.uid()) = user_id)', table_name, table_name);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', table_name, table_name);
    execute format('create policy %I_update on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', table_name, table_name);
    execute format('create policy %I_delete on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', table_name, table_name);
  end loop;
end;
$$;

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
    sum(case when t.base_currency = b.currency then t.base_amount
      else round(t.base_amount * public.fn_rate(t.base_currency, b.currency, t.transaction_date), 4) end)::numeric(20,4) as amount,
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
    sum(case when c.base_currency = b.currency then c.base_amount
      else round(c.base_amount * public.fn_rate(c.base_currency, b.currency, c.contribution_date), 4) end)::numeric(20,4),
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
    sum(case when m.currency = b.currency then m.amount
      else round(m.amount * public.fn_rate(m.currency, b.currency, m.movement_date), 4) end)::numeric(20,4),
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
  select contribution_date as event_date
  from public.investment_contributions
  where user_id = auth.uid() and status = 'confirmed'
  union all
  select valuation_date
  from public.investment_valuations
  where user_id = auth.uid()
),
bounds as (
  select date_trunc('month', min(event_date))::date as first_month
  from events
),
months as (
  select generate_series(
    b.first_month,
    date_trunc('month', (now() at time zone 'Africa/Nairobi'))::date,
    interval '1 month'
  )::date as month
  from bounds b
  where b.first_month is not null
),
contribution_totals as (
  select m.month,
    coalesce(sum(
      case when c.base_currency = b.currency then c.base_amount
        else round(c.base_amount * public.fn_rate(c.base_currency, b.currency, c.contribution_date), 4)
      end
    ), 0)::numeric(20,4) as monthly_contributions
  from months m
  cross join current_base b
  left join public.investment_contributions c
    on c.user_id = auth.uid()
    and c.status = 'confirmed'
    and c.contribution_date < (m.month + interval '1 month')::date
  group by m.month
),
cumulative as (
  select month,
    sum(monthly_contributions) over (order by month rows between unbounded preceding and current row)::numeric(20,4) as cumulative_contributions
  from contribution_totals
),
holdings as (
  select distinct investment_account_id, investment_asset_id
  from public.investment_valuations
  where user_id = auth.uid()
),
market_values as (
  select m.month,
    sum(
      case when latest.base_currency = b.currency then latest.base_amount
        else round(latest.base_amount * public.fn_rate(latest.base_currency, b.currency, latest.valuation_date), 4)
      end
    )::numeric(20,4) as market_value,
    count(latest.id)::integer as valuation_count
  from months m
  cross join holdings h
  cross join current_base b
  left join lateral (
    select v.id, v.base_currency, v.base_amount, v.valuation_date
    from public.investment_valuations v
    where v.user_id = auth.uid()
      and v.investment_account_id = h.investment_account_id
      and v.investment_asset_id = h.investment_asset_id
      and v.valuation_date < (m.month + interval '1 month')::date
    order by v.valuation_date desc, v.created_at desc
    limit 1
  ) latest on true
  group by m.month
)
select c.month,
  c.cumulative_contributions,
  case when coalesce(mv.valuation_count, 0) > 0 then mv.market_value else null end as market_value,
  case when coalesce(mv.valuation_count, 0) > 0
    then (mv.market_value - c.cumulative_contributions)::numeric(20,4)
    else null
  end as profit,
  b.currency
from cumulative c
cross join current_base b
left join market_values mv on mv.month = c.month
where auth.uid() is not null
order by c.month;

create or replace view public.v_monthly_expense_summary
with (security_invoker = true)
as
select e.user_id,
  date_trunc('month', e.expense_date)::date as month,
  e.base_currency as currency,
  sum(e.base_amount)::numeric(20,4) as total_spend,
  count(*)::integer as expense_count
from public.expenses e
where e.user_id = auth.uid()
group by e.user_id, date_trunc('month', e.expense_date)::date, e.base_currency;

grant select on public.v_ai_financial_comparison_monthly to authenticated;
grant select on public.v_investment_performance_curve to authenticated;
grant select on public.v_monthly_expense_summary to authenticated;
revoke all on public.v_ai_financial_comparison_monthly from anon;
revoke all on public.v_investment_performance_curve from anon;
revoke all on public.v_monthly_expense_summary from anon;
