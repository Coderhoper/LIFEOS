alter table public.application_settings
  add column if not exists ai_enabled boolean not null default false;

create table public.financial_scenarios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  scenario_type text not null check (scenario_type in ('conservative', 'moderate', 'optimistic', 'custom')),
  projection_months integer not null default 120 check (projection_months between 1 and 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.scenario_assumptions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scenario_id uuid not null,
  monthly_salary_contribution_usd numeric(18, 4) not null default 0 check (monthly_salary_contribution_usd >= 0),
  annual_contribution_increase_pct numeric(8, 4) not null default 0 check (annual_contribution_increase_pct between 0 and 100),
  monthly_forex_withdrawals_usd numeric(18, 4) not null default 0 check (monthly_forex_withdrawals_usd >= 0),
  monthly_software_income_usd numeric(18, 4) not null default 0 check (monthly_software_income_usd >= 0),
  monthly_freelance_income_usd numeric(18, 4) not null default 0 check (monthly_freelance_income_usd >= 0),
  monthly_other_income_usd numeric(18, 4) not null default 0 check (monthly_other_income_usd >= 0),
  fx_path jsonb not null default '[]'::jsonb check (
    jsonb_typeof(fx_path) = 'array' and jsonb_array_length(fx_path) <= 50
  ),
  annual_return_pct numeric(8, 4) not null default 0 check (annual_return_pct > -100 and annual_return_pct <= 100),
  annual_fees_pct numeric(8, 4) not null default 0 check (annual_fees_pct between 0 and 50),
  annual_inflation_pct numeric(8, 4) not null default 0 check (annual_inflation_pct between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, scenario_id),
  foreign key (user_id, scenario_id) references public.financial_scenarios(user_id, id) on delete cascade
);

create table public.scenario_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scenario_id uuid not null,
  assumptions_snapshot jsonb not null,
  result jsonb not null,
  computed_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, scenario_id) references public.financial_scenarios(user_id, id) on delete cascade
);

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'New analysis' check (length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) between 1 and 12000),
  data_sources text[] not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (user_id, conversation_id) references public.ai_conversations(user_id, id) on delete cascade
);

create table public.ai_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  period_type text not null check (period_type in ('weekly', 'monthly')),
  period_start date not null,
  period_end date not null,
  content text not null check (length(content) between 1 and 12000),
  data_snapshot jsonb not null,
  source_views text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (user_id, id),
  check (period_end >= period_start)
);

create table public.ai_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  updated_at timestamptz not null default now()
);

create or replace function public.touch_stage7_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger financial_scenarios_updated
before update on public.financial_scenarios
for each row execute function public.touch_stage7_updated_at();

create trigger scenario_assumptions_updated
before update on public.scenario_assumptions
for each row execute function public.touch_stage7_updated_at();

create trigger ai_conversations_updated
before update on public.ai_conversations
for each row execute function public.touch_stage7_updated_at();

create index scenario_results_latest_idx
  on public.scenario_results(user_id, scenario_id, computed_at desc);
create index ai_messages_conversation_idx
  on public.ai_messages(user_id, conversation_id, created_at);
create index ai_reviews_period_idx
  on public.ai_reviews(user_id, period_type, period_start desc);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'financial_scenarios', 'scenario_assumptions', 'scenario_results',
    'ai_conversations', 'ai_messages', 'ai_reviews'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('alter table public.%I force row level security', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('revoke all on public.%I from anon', table_name);
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', table_name, table_name);
  end loop;
end;
$$;

alter table public.ai_rate_limits enable row level security;
alter table public.ai_rate_limits force row level security;
revoke all on public.ai_rate_limits from public, anon, authenticated;

create or replace function public.rpc_run_scenario(p_scenario_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_scenario public.financial_scenarios%rowtype;
  v_assumptions public.scenario_assumptions%rowtype;
  v_currency public.currency_code;
  v_as_of date := (now() at time zone 'Africa/Nairobi')::date;
  v_current_contributions numeric(20, 4);
  v_contribution_count integer;
  v_portfolio_start numeric(20, 4);
  v_net_worth_start numeric(20, 4);
  v_investment_valuation_count integer;
  v_all_valuation_count integer;
  v_fx_default numeric(18, 8);
  v_fx_used numeric(18, 8);
  v_fx_index integer;
  v_month integer;
  v_milestone_month integer;
  v_year_number integer;
  v_monthly_contribution numeric(20, 4);
  v_cumulative_contributions numeric(20, 4);
  v_portfolio_value numeric(20, 4);
  v_growth_rate numeric;
  v_contribution_series jsonb := '[]'::jsonb;
  v_portfolio_series jsonb := '[]'::jsonb;
  v_milestone_values numeric[] := array[10000, 25000, 50000, 100000]::numeric[];
  v_milestone_months integer[] := array[null, null, null, null]::integer[];
  v_milestones jsonb := '[]'::jsonb;
  v_result jsonb;
  v_result_id uuid;
  v_missing_data text[] := array[]::text[];
  v_salary_monthly numeric(20, 4);
  v_other_monthly numeric(20, 4);
begin
  if v_user_id is null then
    raise exception 'Authentication is required to run a scenario' using errcode = '42501';
  end if;

  select * into v_scenario
  from public.financial_scenarios
  where id = p_scenario_id and user_id = v_user_id;
  if not found then
    raise exception 'Scenario was not found' using errcode = 'P0002';
  end if;

  select * into v_assumptions
  from public.scenario_assumptions
  where scenario_id = p_scenario_id and user_id = v_user_id;
  if not found then
    raise exception 'Scenario assumptions were not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_assumptions.fx_path) as rate(value)
    where jsonb_typeof(rate.value) <> 'number'
  ) then
    raise exception 'Each FX path value must be a numeric exchange rate' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(v_assumptions.fx_path) as rate(value)
    where (rate.value #>> '{}')::numeric <= 0
  ) then
    raise exception 'Each FX path value must be a positive exchange rate' using errcode = '22023';
  end if;

  select coalesce(settings.base_currency, profile.base_currency, 'KES'::public.currency_code)
    into v_currency
  from (select 1) as singleton
  left join public.application_settings settings on settings.user_id = v_user_id
  left join public.profiles profile on profile.user_id = v_user_id;

  select coalesce(sum(contribution.amount_usd), 0)::numeric(20, 4), count(*)::integer
    into v_current_contributions, v_contribution_count
  from public.investment_contributions contribution
  where contribution.user_id = v_user_id and contribution.status = 'confirmed';

  select count(*)::integer, coalesce(sum(valuation.current_base_amount), 0)::numeric(20, 4)
    into v_investment_valuation_count, v_portfolio_start
  from public.v_investment_latest_valuation valuation
  where valuation.user_id = v_user_id and valuation.valuation_date <= v_as_of;

  select count(*)::integer
    into v_all_valuation_count
  from (
    select valuation.id
    from public.v_asset_valuations_current valuation
    where valuation.user_id = v_user_id
    union all
    select valuation.investment_asset_id
    from public.v_investment_latest_valuation valuation
    where valuation.user_id = v_user_id and valuation.valuation_date <= v_as_of
    union all
    select valuation.id
    from public.v_liability_valuations_current valuation
    where valuation.user_id = v_user_id
  ) valuations;

  if v_all_valuation_count > 0 then
    select net_worth into v_net_worth_start
    from public.v_net_worth_current
    where user_id = v_user_id;
  end if;

  if v_currency = 'USD' then
    v_fx_default := 1;
  else
    select rate into v_fx_default
    from public.exchange_rates
    where user_id = v_user_id and base = 'USD' and quote = v_currency and rate_date <= v_as_of
    order by rate_date desc
    limit 1;
  end if;

  if v_contribution_count = 0 then
    v_missing_data := array_append(v_missing_data, 'No confirmed contribution records exist; the contribution starting total is zero.');
  end if;
  if v_investment_valuation_count = 0 then
    v_missing_data := array_append(v_missing_data, 'No current investment valuations exist; portfolio-value projections are unavailable.');
  end if;
  if v_all_valuation_count = 0 then
    v_missing_data := array_append(v_missing_data, 'No current asset or liability valuations exist; net-worth projections are unavailable.');
  end if;
  if v_currency <> 'USD' and v_fx_default is null and jsonb_array_length(v_assumptions.fx_path) = 0 then
    v_missing_data := array_append(v_missing_data, 'No USD-to-base-currency rate or FX path is available; portfolio projections are unavailable.');
  end if;

  v_cumulative_contributions := v_current_contributions;
  v_contribution_series := v_contribution_series || jsonb_build_array(jsonb_build_object(
    'month', 0,
    'date', v_as_of,
    'monthly_contribution_usd', 0,
    'cumulative_contributions_usd', v_cumulative_contributions
  ));

  for v_month in 1..v_scenario.projection_months loop
    v_year_number := floor((v_month - 1)::numeric / 12)::integer;
    v_salary_monthly := v_assumptions.monthly_salary_contribution_usd
      * power(1 + v_assumptions.annual_contribution_increase_pct / 100, v_year_number);
    v_other_monthly := v_assumptions.monthly_forex_withdrawals_usd
      + v_assumptions.monthly_software_income_usd
      + v_assumptions.monthly_freelance_income_usd
      + v_assumptions.monthly_other_income_usd;
    v_monthly_contribution := v_salary_monthly + v_other_monthly;
    v_cumulative_contributions := v_cumulative_contributions + v_monthly_contribution;

    v_contribution_series := v_contribution_series || jsonb_build_array(jsonb_build_object(
      'month', v_month,
      'date', (v_as_of + make_interval(months => v_month))::date,
      'monthly_contribution_usd', round(v_monthly_contribution, 4),
      'cumulative_contributions_usd', round(v_cumulative_contributions, 4)
    ));

    if v_investment_valuation_count > 0 then
      if jsonb_array_length(v_assumptions.fx_path) > 0 then
        v_fx_index := least(v_year_number, jsonb_array_length(v_assumptions.fx_path) - 1);
        v_fx_used := (v_assumptions.fx_path ->> v_fx_index)::numeric;
      else
        v_fx_used := v_fx_default;
      end if;

      if v_fx_used is not null then
        if v_month = 1 then
          v_portfolio_value := v_portfolio_start;
        end if;
        v_growth_rate := power(1 + v_assumptions.annual_return_pct / 100, 1.0 / 12)
          / power(1 + v_assumptions.annual_fees_pct / 100, 1.0 / 12) - 1;
        v_portfolio_value := v_portfolio_value * (1 + v_growth_rate)
          + v_monthly_contribution * v_fx_used;
        v_portfolio_series := v_portfolio_series || jsonb_build_array(jsonb_build_object(
          'month', v_month,
          'date', (v_as_of + make_interval(months => v_month))::date,
          'portfolio_value_base', round(v_portfolio_value, 4),
          'portfolio_value_real_base', round(
            v_portfolio_value / power(1 + v_assumptions.annual_inflation_pct / 100, v_month / 12.0),
            4
          ),
          'net_worth_base', case when v_net_worth_start is null then null
            else round(v_net_worth_start + v_portfolio_value - v_portfolio_start, 4) end,
          'net_worth_real_base', case when v_net_worth_start is null then null
            else round(
              (v_net_worth_start + v_portfolio_value - v_portfolio_start)
                / power(1 + v_assumptions.annual_inflation_pct / 100, v_month / 12.0),
              4
            ) end,
          'fx_usd_to_base', v_fx_used
        ));
      end if;
    end if;
  end loop;

  for v_month in 1..array_length(v_milestone_values, 1) loop
    if v_current_contributions >= v_milestone_values[v_month] then
      v_milestone_months[v_month] := 0;
    else
      select (point.value ->> 'month')::integer into v_milestone_month
      from jsonb_array_elements(v_contribution_series) as point(value)
      where (point.value ->> 'cumulative_contributions_usd')::numeric >= v_milestone_values[v_month]
      order by (point.value ->> 'month')::integer
      limit 1;
      v_milestone_months[v_month] := v_milestone_month;
    end if;
    v_milestones := v_milestones || jsonb_build_array(jsonb_build_object(
      'target_usd', v_milestone_values[v_month],
      'month', v_milestone_months[v_month]
    ));
  end loop;

  v_result := jsonb_build_object(
    'scenario_id', p_scenario_id,
    'scenario_name', v_scenario.name,
    'scenario_type', v_scenario.scenario_type,
    'as_of_date', v_as_of,
    'base_currency', v_currency,
    'assumptions', jsonb_build_object(
      'monthly_salary_contribution_usd', v_assumptions.monthly_salary_contribution_usd,
      'annual_contribution_increase_pct', v_assumptions.annual_contribution_increase_pct,
      'monthly_forex_withdrawals_usd', v_assumptions.monthly_forex_withdrawals_usd,
      'monthly_software_income_usd', v_assumptions.monthly_software_income_usd,
      'monthly_freelance_income_usd', v_assumptions.monthly_freelance_income_usd,
      'monthly_other_income_usd', v_assumptions.monthly_other_income_usd,
      'fx_path', v_assumptions.fx_path,
      'annual_return_pct', v_assumptions.annual_return_pct,
      'annual_fees_pct', v_assumptions.annual_fees_pct,
      'annual_inflation_pct', v_assumptions.annual_inflation_pct,
      'projection_months', v_scenario.projection_months
    ),
    'starting_values', jsonb_build_object(
      'current_contributions_usd', v_current_contributions,
      'confirmed_contribution_records', v_contribution_count,
      'current_portfolio_value_base', case when v_investment_valuation_count > 0 then v_portfolio_start else null end,
      'current_net_worth_base', v_net_worth_start,
      'investment_valuation_records', v_investment_valuation_count,
      'all_valuation_records', v_all_valuation_count
    ),
    'contribution_series', v_contribution_series,
    'portfolio_series', v_portfolio_series,
    'milestones', v_milestones,
    'missing_data', to_jsonb(v_missing_data)
  );

  insert into public.scenario_results(user_id, scenario_id, assumptions_snapshot, result)
  values (
    v_user_id,
    p_scenario_id,
    jsonb_build_object(
      'monthly_salary_contribution_usd', v_assumptions.monthly_salary_contribution_usd,
      'annual_contribution_increase_pct', v_assumptions.annual_contribution_increase_pct,
      'monthly_forex_withdrawals_usd', v_assumptions.monthly_forex_withdrawals_usd,
      'monthly_software_income_usd', v_assumptions.monthly_software_income_usd,
      'monthly_freelance_income_usd', v_assumptions.monthly_freelance_income_usd,
      'monthly_other_income_usd', v_assumptions.monthly_other_income_usd,
      'fx_path', v_assumptions.fx_path,
      'annual_return_pct', v_assumptions.annual_return_pct,
      'annual_fees_pct', v_assumptions.annual_fees_pct,
      'annual_inflation_pct', v_assumptions.annual_inflation_pct,
      'projection_months', v_scenario.projection_months
    ),
    v_result
  )
  returning id into v_result_id;

  return jsonb_build_object('result_id', v_result_id, 'result', v_result);
end;
$$;

create or replace function public.rpc_consume_ai_rate_limit()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  insert into public.ai_rate_limits(user_id, window_started_at, request_count)
  values (v_user_id, clock_timestamp(), 1)
  on conflict (user_id) do update
  set window_started_at = case
        when public.ai_rate_limits.window_started_at <= clock_timestamp() - interval '1 hour'
          then clock_timestamp()
        else public.ai_rate_limits.window_started_at
      end,
      request_count = case
        when public.ai_rate_limits.window_started_at <= clock_timestamp() - interval '1 hour'
          then 1
        else public.ai_rate_limits.request_count + 1
      end,
      updated_at = clock_timestamp()
  returning request_count into v_request_count;

  return v_request_count <= 20;
end;
$$;

revoke all on function public.rpc_run_scenario(uuid) from public, anon;
grant execute on function public.rpc_run_scenario(uuid) to authenticated;
revoke all on function public.rpc_consume_ai_rate_limit() from public, anon, authenticated;
grant execute on function public.rpc_consume_ai_rate_limit() to authenticated;
revoke all on function public.touch_stage7_updated_at() from public, anon, authenticated;

create or replace view public.v_ai_income_monthly
with (security_invoker = true)
as
select transaction.user_id,
       date_trunc('month', transaction.transaction_date)::date as month,
       source.category,
       transaction.stage,
       transaction.base_currency as currency,
       sum(transaction.base_amount)::numeric(20, 4) as amount,
       count(*)::integer as transaction_count
from public.income_transactions transaction
join public.income_sources source
  on source.user_id = transaction.user_id and source.id = transaction.income_source_id
where transaction.user_id = auth.uid() and transaction.stage <> 'expected'
group by transaction.user_id, date_trunc('month', transaction.transaction_date)::date,
         source.category, transaction.stage, transaction.base_currency;

create or replace view public.v_ai_contributions
with (security_invoker = true)
as
select contribution.user_id,
       date_trunc('month', contribution.contribution_date)::date as month,
       contribution.source,
       sum(contribution.amount_usd)::numeric(20, 4) as amount_usd,
       sum(contribution.base_amount)::numeric(20, 4) as amount_base,
       contribution.base_currency,
       count(*)::integer as contribution_count
from public.investment_contributions contribution
where contribution.user_id = auth.uid() and contribution.status = 'confirmed'
group by contribution.user_id, date_trunc('month', contribution.contribution_date)::date,
         contribution.source, contribution.base_currency;

create or replace view public.v_ai_portfolio_summary
with (security_invoker = true)
as
select summary.user_id, summary.currency, summary.contributions_base, summary.contributions_usd,
       summary.market_value, summary.unrealised_return, summary.realised_return,
       summary.dividends, summary.interest, summary.total_return,
       summary.valued_holdings, summary.total_holdings
from public.v_portfolio_summary summary
where summary.user_id = auth.uid();

create or replace view public.v_ai_net_worth
with (security_invoker = true)
as
select current.user_id, current.currency, current.total_assets,
       current.total_liabilities, current.net_worth
from public.v_net_worth_current current
where current.user_id = auth.uid();

create or replace view public.v_ai_net_worth_history
with (security_invoker = true)
as
select snapshot.user_id, snapshot.snapshot_date, snapshot.current_currency as currency,
       snapshot.current_total_assets as total_assets,
       snapshot.current_total_liabilities as total_liabilities,
       snapshot.current_net_worth as net_worth
from public.v_net_worth_snapshot_history snapshot
where snapshot.user_id = auth.uid();

create or replace view public.v_ai_forex_monthly
with (security_invoker = true)
as
select monthly.user_id, monthly.month, monthly.currency,
       monthly.trade_count, monthly.net_pl
from public.v_forex_monthly_realised monthly
where monthly.user_id = auth.uid();

create or replace view public.v_ai_forex_stats
with (security_invoker = true)
as
select stats.user_id, stats.currency, stats.total_trades, stats.wins, stats.losses,
       stats.breakeven, stats.win_rate_pct, stats.gross_profit, stats.gross_loss,
       stats.profit_factor, stats.net_pl, stats.expectancy, stats.max_drawdown,
       stats.average_r
from public.v_forex_trade_stats stats
where stats.user_id = auth.uid();

create or replace view public.v_ai_learning_hours
with (security_invoker = true)
as
select hours.user_id, hours.session_date, hours.topic, hours.skill_name,
       hours.project_name, hours.actual_hours, hours.duration_minutes
from public.v_learning_hours hours
where hours.user_id = auth.uid();

create or replace view public.v_ai_project_progress
with (security_invoker = true)
as
select project.user_id, project.name, project.status, project.total_tasks,
       project.completed_tasks, project.total_milestones, project.completed_milestones,
       project.estimated_hours, project.actual_hours, project.progress_pct
from public.v_project_progress project
where project.user_id = auth.uid();

create or replace view public.v_ai_goal_progress
with (security_invoker = true)
as
select goal.user_id, goal.title, goal.status, goal.measure, goal.progress_pct,
       goal.deadline, goal.target_value, goal.target_currency
from public.v_goal_progress goal
where goal.user_id = auth.uid();

create or replace view public.v_ai_activity_monthly
with (security_invoker = true)
as
select completion.user_id,
       date_trunc('month', completion.occurrence_date)::date as month,
       count(*) filter (where completion.status = 'completed')::integer as completed_count,
       coalesce(sum(completion.duration_minutes) filter (where completion.status = 'completed'), 0)::integer as completed_minutes
from public.activity_completions completion
where completion.user_id = auth.uid()
group by completion.user_id, date_trunc('month', completion.occurrence_date)::date;

create or replace view public.v_ai_habit_monthly
with (security_invoker = true)
as
select log.user_id,
       date_trunc('month', log.log_date)::date as month,
       count(*) filter (where log.completed)::integer as completed_count,
       count(*)::integer as logged_count,
       case when count(*) = 0 then 0
         else round(100.0 * count(*) filter (where log.completed) / count(*), 2)
       end::numeric(8, 2) as consistency_pct
from public.habit_logs log
where log.user_id = auth.uid()
group by log.user_id, date_trunc('month', log.log_date)::date;

create or replace view public.v_ai_scenario_results
with (security_invoker = true)
as
select scenario.user_id, scenario.name, scenario.scenario_type,
       result.assumptions_snapshot,
       result.result -> 'starting_values' as starting_values,
       result.result -> 'milestones' as contribution_milestones,
       result.result -> 'missing_data' as missing_data,
       result.computed_at
from public.scenario_results result
join public.financial_scenarios scenario
  on scenario.user_id = result.user_id and scenario.id = result.scenario_id
where result.user_id = auth.uid();

revoke all on public.v_ai_income_monthly, public.v_ai_contributions, public.v_ai_portfolio_summary,
  public.v_ai_net_worth, public.v_ai_net_worth_history, public.v_ai_forex_monthly,
  public.v_ai_forex_stats, public.v_ai_learning_hours, public.v_ai_project_progress,
  public.v_ai_goal_progress, public.v_ai_activity_monthly, public.v_ai_habit_monthly,
  public.v_ai_scenario_results from public, anon;
grant select on public.v_ai_income_monthly, public.v_ai_contributions, public.v_ai_portfolio_summary,
  public.v_ai_net_worth, public.v_ai_net_worth_history, public.v_ai_forex_monthly,
  public.v_ai_forex_stats, public.v_ai_learning_hours, public.v_ai_project_progress,
  public.v_ai_goal_progress, public.v_ai_activity_monthly, public.v_ai_habit_monthly,
  public.v_ai_scenario_results to authenticated;
