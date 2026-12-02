create table public.investment_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  provider_type text not null default 'other',
  website text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.investment_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider_id uuid not null,
  name text not null,
  account_type text not null default 'brokerage',
  currency public.currency_code not null,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name),
  foreign key (user_id, provider_id) references public.investment_providers(user_id, id) on delete restrict
);

create table public.investment_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symbol text,
  name text not null,
  asset_class public.asset_class not null,
  currency public.currency_code not null,
  exchange text,
  country text,
  is_active boolean not null default true,
  is_custom boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, symbol)
);

create table public.target_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset_class public.asset_class not null,
  target_pct numeric(5, 2) not null check (target_pct >= 0 and target_pct <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, asset_class),
  unique (user_id, id)
);

create table public.investment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investment_account_id uuid not null,
  investment_asset_id uuid,
  transaction_type public.inv_tx_type not null,
  transaction_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  quantity numeric(24, 10),
  unit_price numeric(24, 10),
  amount numeric(20, 4) not null check (amount > 0),
  currency public.currency_code not null,
  base_currency public.currency_code not null,
  rate_to_base numeric(18, 8) not null check (rate_to_base > 0),
  base_amount numeric(20, 4) not null check (base_amount > 0),
  fee_amount numeric(20, 4) not null default 0 check (fee_amount >= 0),
  fee_base_amount numeric(20, 4) not null default 0 check (fee_base_amount >= 0),
  tax_amount numeric(20, 4) not null default 0 check (tax_amount >= 0),
  tax_base_amount numeric(20, 4) not null default 0 check (tax_base_amount >= 0),
  provider_ref text,
  verification_reference text,
  document_id uuid references public.documents(id) on delete set null,
  status public.record_status not null default 'confirmed' check (status in ('confirmed', 'reversed')),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, investment_account_id) references public.investment_accounts(user_id, id) on delete restrict,
  foreign key (user_id, investment_asset_id) references public.investment_assets(user_id, id) on delete restrict,
  constraint investment_transaction_asset_shape check (
    (transaction_type in ('buy', 'sell') and investment_asset_id is not null
      and quantity is not null and quantity > 0 and unit_price is not null and unit_price > 0)
    or (transaction_type not in ('buy', 'sell') and quantity is null and unit_price is null)
  ),
  constraint investment_transaction_value_matches check (
    transaction_type not in ('buy', 'sell')
    or abs(amount - quantity * unit_price) <= 0.0001
  )
);

create unique index investment_transactions_provider_ref_idx
  on public.investment_transactions(user_id, investment_account_id, lower(provider_ref))
  where provider_ref is not null and btrim(provider_ref) <> '';

create table public.investment_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investment_account_id uuid not null,
  investment_asset_id uuid not null,
  valuation_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  amount numeric(20, 4) not null check (amount >= 0),
  currency public.currency_code not null,
  base_currency public.currency_code not null,
  rate_to_base numeric(18, 8) not null check (rate_to_base > 0),
  base_amount numeric(20, 4) not null check (base_amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, investment_account_id, investment_asset_id, valuation_date),
  foreign key (user_id, investment_account_id) references public.investment_accounts(user_id, id) on delete cascade,
  foreign key (user_id, investment_asset_id) references public.investment_assets(user_id, id) on delete restrict
);

create table public.contribution_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  target_amount numeric(20, 4) not null check (target_amount > 0),
  currency public.currency_code not null,
  start_date date not null,
  deadline date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  constraint contribution_target_dates check (deadline >= start_date)
);

create unique index contribution_targets_one_active_idx
  on public.contribution_targets(user_id) where is_active;

create table public.contribution_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  source public.contribution_source not null,
  planned_amount numeric(20, 4) not null check (planned_amount > 0),
  currency public.currency_code not null,
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'quarterly', 'annual', 'one_time')),
  start_date date not null,
  end_date date,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  constraint contribution_plan_dates check (end_date is null or end_date >= start_date)
);

create table public.investment_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investment_tx_id uuid not null,
  source public.contribution_source not null,
  contribution_date date not null,
  amount numeric(20, 4) not null check (amount > 0),
  currency public.currency_code not null,
  usd_rate numeric(18, 8) not null check (usd_rate > 0),
  amount_usd numeric(20, 4) not null check (amount_usd > 0),
  base_currency public.currency_code not null,
  base_rate numeric(18, 8) not null check (base_rate > 0),
  base_amount numeric(20, 4) not null check (base_amount > 0),
  income_transaction_id uuid,
  forex_withdrawal_id uuid,
  status public.record_status not null default 'confirmed' check (status in ('confirmed', 'reversed')),
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, investment_tx_id),
  unique (user_id, income_transaction_id),
  unique (user_id, forex_withdrawal_id),
  foreign key (user_id, investment_tx_id) references public.investment_transactions(user_id, id) on delete restrict,
  foreign key (user_id, income_transaction_id) references public.income_transactions(user_id, id) on delete restrict,
  foreign key (user_id, forex_withdrawal_id) references public.forex_withdrawals(user_id, id) on delete restrict,
  constraint contribution_source_reference check (
    (source = 'forex_withdrawal' and forex_withdrawal_id is not null and income_transaction_id is null)
    or (source <> 'forex_withdrawal' and forex_withdrawal_id is null)
  )
);

alter table public.assets
  add constraint assets_linked_investment_account_fk
  foreign key (user_id, linked_investment_account_id)
  references public.investment_accounts(user_id, id) on delete restrict;

alter table public.contribution_chain_links
  add constraint contribution_chain_investment_transfer_fk
  foreign key (user_id, investment_transfer_id)
  references public.investment_transactions(user_id, id) on delete restrict,
  add constraint contribution_chain_investment_contribution_fk
  foreign key (user_id, investment_contribution_id)
  references public.investment_contributions(user_id, id) on delete restrict;

create or replace function public.seed_stage5_investments(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_user_id is null then return; end if;
  insert into public.target_allocations(user_id, asset_class, target_pct)
  values
    (p_user_id, 'nse_equity', 30),
    (p_user_id, 'intl_equity', 30),
    (p_user_id, 'etf', 20),
    (p_user_id, 'money_market', 10),
    (p_user_id, 't_bill', 10)
  on conflict (user_id, asset_class) do nothing;
  insert into public.contribution_targets(user_id, name, target_amount, currency, start_date, deadline)
  select p_user_id, 'Personal investment contributions', 10000, 'USD', '2026-12-01', '2028-12-31'
  where not exists (select 1 from public.contribution_targets where user_id = p_user_id and is_active);
  insert into public.contribution_plans(user_id, name, source, planned_amount, currency, frequency, start_date, notes)
  select p_user_id, 'Salary contribution plan', 'salary', 5000, 'KES', 'monthly', '2026-12-01', 'Plan only; no contribution is recorded until a deposit is verified.'
  where not exists (select 1 from public.contribution_plans where user_id = p_user_id and name = 'Salary contribution plan');
  insert into public.integration_status(user_id, integration, status)
  values (p_user_id, 'market_data', 'not_configured')
  on conflict (user_id, integration) do nothing;
end;
$$;

create or replace function public.seed_stage5_investments_after_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_stage5_investments(new.user_id);
  return new;
end;
$$;

create trigger profiles_seed_stage5_investments
after insert on public.profiles
for each row execute function public.seed_stage5_investments_after_profile();

select public.seed_stage5_investments(user_id) from public.profiles;
revoke all on function public.seed_stage5_investments(uuid) from public, anon, authenticated;
revoke all on function public.seed_stage5_investments_after_profile() from public, anon, authenticated;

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
  select coalesce(sum(target_pct), 0) into v_total
  from public.target_allocations where user_id = v_user_id;
  if v_total <> 100 then
    raise exception 'Target allocation percentages must total 100; current total is %', v_total
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create constraint trigger target_allocations_total_check
after insert or update or delete on public.target_allocations
deferrable initially deferred
for each row execute function public.check_target_allocation_total();

create or replace function public.set_investment_transaction_rates()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_base_currency public.currency_code;
begin
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'Cannot record an investment transaction for another user' using errcode = '42501';
  end if;
  select coalesce(s.base_currency, p.base_currency) into v_base_currency
  from public.profiles p
  left join public.application_settings s on s.user_id = p.user_id
  where p.user_id = new.user_id;
  if v_base_currency is null then
    raise exception 'Set a base currency before recording investment transactions' using errcode = 'P0001';
  end if;
  new.base_currency := v_base_currency;
  new.rate_to_base := public.fn_rate(new.currency, v_base_currency, new.transaction_date);
  new.base_amount := round(new.amount * new.rate_to_base, 4);
  new.fee_base_amount := round(new.fee_amount * new.rate_to_base, 4);
  new.tax_base_amount := round(new.tax_amount * new.rate_to_base, 4);
  return new;
end;
$$;

create trigger investment_transactions_set_rates
before insert or update on public.investment_transactions
for each row execute function public.set_investment_transaction_rates();

create or replace function public.set_investment_valuation_rates()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_base_currency public.currency_code;
begin
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'Cannot record an investment valuation for another user' using errcode = '42501';
  end if;
  select coalesce(s.base_currency, p.base_currency) into v_base_currency
  from public.profiles p
  left join public.application_settings s on s.user_id = p.user_id
  where p.user_id = new.user_id;
  if v_base_currency is null then
    raise exception 'Set a base currency before recording investment valuations' using errcode = 'P0001';
  end if;
  new.base_currency := v_base_currency;
  new.rate_to_base := public.fn_rate(new.currency, v_base_currency, new.valuation_date);
  new.base_amount := round(new.amount * new.rate_to_base, 4);
  return new;
end;
$$;

create trigger investment_valuations_set_rates
before insert or update on public.investment_valuations
for each row execute function public.set_investment_valuation_rates();

create or replace function public.guard_investment_oversell()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_held numeric(24, 10);
begin
  if new.transaction_type <> 'sell' or new.status <> 'confirmed' then return new; end if;
  perform 1 from public.investment_accounts
  where user_id = new.user_id and id = new.investment_account_id
  for update;
  select coalesce(sum(case when transaction_type = 'buy' then quantity else -quantity end), 0)
  into v_held
  from public.investment_transactions
  where user_id = new.user_id and investment_account_id = new.investment_account_id
    and investment_asset_id = new.investment_asset_id and status = 'confirmed'
    and transaction_type in ('buy', 'sell')
    and (tg_op = 'INSERT' or id <> new.id);
  if new.quantity > v_held then
    raise exception 'Sell quantity % exceeds available holdings %', new.quantity, v_held
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger investment_transactions_no_oversell
before insert or update on public.investment_transactions
for each row execute function public.guard_investment_oversell();

create or replace function public.guard_investment_transaction_mutation()
returns trigger
language plpgsql
as $$
begin
  if current_setting('lifeos.investment_rpc', true) is distinct from 'on' then
    raise exception 'Investment transactions are managed through investment RPCs'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger investment_transactions_rpc_only
before insert or update or delete on public.investment_transactions
for each row execute function public.guard_investment_transaction_mutation();

create or replace function public.rpc_record_investment_transaction(
  p_investment_account_id uuid,
  p_transaction_type public.inv_tx_type,
  p_amount numeric,
  p_currency public.currency_code,
  p_transaction_date date default (now() at time zone 'Africa/Nairobi')::date,
  p_investment_asset_id uuid default null,
  p_quantity numeric default null,
  p_unit_price numeric default null,
  p_fee_amount numeric default 0,
  p_tax_amount numeric default 0,
  p_provider_ref text default null,
  p_verification_reference text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or p_currency is null or p_transaction_date is null
    or p_fee_amount is null or p_fee_amount < 0 or p_tax_amount is null or p_tax_amount < 0 then
    raise exception 'A positive amount, currency, date, and non-negative fees/taxes are required' using errcode = '22023';
  end if;
  if p_transaction_type in ('buy', 'sell') then
    if p_investment_asset_id is null or p_quantity is null or p_quantity <= 0 or p_unit_price is null or p_unit_price <= 0
      or abs(p_amount - p_quantity * p_unit_price) > 0.0001 then
      raise exception 'Buy and sell transactions require an asset, positive quantity and price, and matching total' using errcode = '22023';
    end if;
  elsif p_quantity is not null or p_unit_price is not null or p_investment_asset_id is not null then
    raise exception 'Quantity, unit price, and asset are only accepted for buy/sell transactions' using errcode = '22023';
  end if;
  if p_transaction_type = 'deposit' and coalesce(nullif(btrim(p_verification_reference), ''), '') = '' then
    raise exception 'Deposit transactions require a bank/broker verification reference' using errcode = '22023';
  end if;
  perform set_config('lifeos.investment_rpc', 'on', true);
  insert into public.investment_transactions(
    user_id, investment_account_id, investment_asset_id, transaction_type, transaction_date,
    quantity, unit_price, amount, currency, fee_amount, tax_amount, provider_ref, verification_reference, notes
  ) values (
    auth.uid(), p_investment_account_id, p_investment_asset_id, p_transaction_type, p_transaction_date,
    p_quantity, p_unit_price, p_amount, p_currency, p_fee_amount, p_tax_amount,
    nullif(btrim(p_provider_ref), ''), nullif(btrim(p_verification_reference), ''), nullif(btrim(p_notes), '')
  ) returning id into v_id;
  perform set_config('lifeos.investment_rpc', 'off', true);
  return v_id;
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

create or replace function public.rpc_transfer_to_investment(
  p_forex_withdrawal_id uuid,
  p_investment_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_withdrawal public.forex_withdrawals%rowtype;
  v_chain public.contribution_chain_links%rowtype;
  v_account public.investment_accounts%rowtype;
  v_tx_id uuid;
  v_contribution_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  select * into v_withdrawal from public.forex_withdrawals
  where id = p_forex_withdrawal_id and user_id = auth.uid() and status = 'confirmed'
  for update;
  if not found then raise exception 'A confirmed Forex withdrawal receipt is required' using errcode = '22023'; end if;
  select * into v_chain from public.contribution_chain_links
  where forex_withdrawal_id = v_withdrawal.id and user_id = auth.uid() for update;
  if not found then raise exception 'Forex receipt contribution-chain link was not found' using errcode = 'P0002'; end if;
  if v_chain.investment_transfer_id is not null or v_chain.investment_contribution_id is not null then
    raise exception 'This Forex receipt has already been transferred or counted' using errcode = '23505';
  end if;
  select * into v_account from public.investment_accounts
  where id = p_investment_account_id and user_id = auth.uid() and is_active;
  if not found then raise exception 'Active investment account not found' using errcode = 'P0002'; end if;
  perform set_config('lifeos.investment_rpc', 'on', true);
  insert into public.investment_transactions(
    user_id, investment_account_id, transaction_type, transaction_date, amount, currency,
    verification_reference, provider_ref, notes
  ) values (
    auth.uid(), v_account.id, 'deposit', (now() at time zone 'Africa/Nairobi')::date,
    v_withdrawal.receipt_amount, v_withdrawal.receipt_currency,
    coalesce(v_withdrawal.reference, 'Forex withdrawal ' || v_withdrawal.id::text),
    'forex-withdrawal-' || v_withdrawal.id::text, 'Transferred from confirmed Forex withdrawal receipt'
  ) returning id into v_tx_id;
  perform set_config('lifeos.investment_rpc', 'off', true);
  update public.contribution_chain_links set investment_transfer_id = v_tx_id
  where id = v_chain.id and user_id = auth.uid();
  v_contribution_id := public.rpc_confirm_contribution(v_tx_id, 'forex_withdrawal', null);
  update public.contribution_chain_links set investment_contribution_id = v_contribution_id
  where id = v_chain.id and user_id = auth.uid();
  return jsonb_build_object('investment_tx_id', v_tx_id, 'contribution_id', v_contribution_id);
exception when others then
  perform set_config('lifeos.investment_rpc', 'off', true);
  raise;
end;
$$;

create or replace function public.rpc_reverse_investment_transaction(
  p_investment_tx_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx public.investment_transactions%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_reason is null or btrim(p_reason) = '' then raise exception 'A reversal reason is required' using errcode = '22023'; end if;
  select * into v_tx from public.investment_transactions
  where id = p_investment_tx_id and user_id = auth.uid() for update;
  if not found then raise exception 'Investment transaction not found' using errcode = 'P0002'; end if;
  if v_tx.status <> 'confirmed' then raise exception 'Investment transaction is already reversed' using errcode = '23505'; end if;
  if v_tx.transaction_type = 'sell' and exists (
    select 1 from public.investment_transactions later
    where later.user_id = v_tx.user_id and later.investment_account_id = v_tx.investment_account_id
      and later.investment_asset_id = v_tx.investment_asset_id and later.status = 'confirmed'
      and later.transaction_type = 'sell' and
      (later.transaction_date, later.created_at, later.id) > (v_tx.transaction_date, v_tx.created_at, v_tx.id)
  ) then
    raise exception 'Reverse later sells before reversing this sale' using errcode = '22023';
  end if;
  perform set_config('lifeos.investment_rpc', 'on', true);
  update public.investment_transactions set status = 'reversed', notes = concat_ws(E'\n', notes, 'Reversed: ' || btrim(p_reason))
  where id = v_tx.id and user_id = auth.uid();
  update public.investment_contributions set status = 'reversed'
  where investment_tx_id = v_tx.id and user_id = auth.uid();
  perform set_config('lifeos.investment_rpc', 'off', true);
  return v_tx.id;
exception when others then
  perform set_config('lifeos.investment_rpc', 'off', true);
  raise;
end;
$$;

create or replace view public.v_investment_positions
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
    w.user_id, w.investment_account_id, w.investment_asset_id,
    w.quantity_held, w.cost_basis, w.realised_gain
  from position_walk w
  order by w.user_id, w.investment_account_id, w.investment_asset_id, w.rn desc
)
select f.user_id, f.investment_account_id, a.name as account_name, p.name as provider_name,
  f.investment_asset_id, i.symbol, i.name as asset_name, i.asset_class, i.currency,
  f.quantity_held::numeric(24, 10) as quantity_held,
  f.cost_basis::numeric(20, 4) as cost_basis_base,
  case when f.quantity_held > 0 then (f.cost_basis / f.quantity_held)::numeric(24, 10) else 0 end as average_cost_base,
  f.realised_gain::numeric(20, 4) as realised_gain_base,
  case when f.quantity_held > 0 then true else false end as is_open
from final_positions f
join public.investment_accounts a on a.user_id = f.user_id and a.id = f.investment_account_id
join public.investment_providers p on p.user_id = a.user_id and p.id = a.provider_id
join public.investment_assets i on i.user_id = f.user_id and i.id = f.investment_asset_id
where f.quantity_held > 0;

create or replace view public.v_investment_latest_valuation
with (security_invoker = true) as
select distinct on (v.investment_account_id, v.investment_asset_id)
  v.user_id, v.investment_account_id, v.investment_asset_id, v.valuation_date,
  v.amount, v.currency, v.base_currency, v.rate_to_base, v.base_amount,
  case when v.base_currency = current_base.currency then v.base_amount
    else round(v.base_amount * public.fn_rate(v.base_currency, current_base.currency, v.valuation_date), 4) end::numeric(20, 4) as current_base_amount,
  current_base.currency as current_currency
from public.investment_valuations v
cross join lateral (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
) current_base
where v.user_id = auth.uid()
order by v.investment_account_id, v.investment_asset_id, v.valuation_date desc, v.created_at desc;

create or replace view public.v_contribution_progress
with (security_invoker = true) as
with active_target as (
  select t.user_id, t.id as target_id, t.target_amount, t.currency, t.start_date, t.deadline, t.name
  from public.contribution_targets t
  where t.user_id = auth.uid() and t.is_active
), contribution_totals as (
  select c.user_id, sum(c.amount_usd)::numeric(20, 4) as amount_usd,
    sum(c.base_amount)::numeric(20, 4) as amount_base
  from public.investment_contributions c
  where c.user_id = auth.uid() and c.status = 'confirmed'
  group by c.user_id
), target_goal as (
  select g.user_id, g.id as goal_id
  from public.goals g
  where g.user_id = auth.uid() and g.measure = 'financial_amount'
    and g.source_view = 'v_contribution_progress' and g.target_currency = 'USD'
)
select t.user_id, g.goal_id, coalesce(c.amount_usd, 0)::numeric as amount,
  'USD'::public.currency_code as currency,
  t.target_id, t.name as target_name, t.target_amount as target_usd,
  coalesce(c.amount_usd, 0)::numeric(20, 4) as actual_usd,
  greatest(t.target_amount - coalesce(c.amount_usd, 0), 0)::numeric(20, 4) as remaining_usd,
  case when t.target_amount > 0 then least(100, coalesce(c.amount_usd, 0) / t.target_amount * 100) else 0 end::numeric(8, 4) as progress_pct,
  coalesce(c.amount_base, 0)::numeric(20, 4) as contribution_base_amount,
  t.start_date, t.deadline
from active_target t
left join contribution_totals c on c.user_id = t.user_id
left join target_goal g on g.user_id = t.user_id;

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
  group by v.user_id
), realised as (
  select p.user_id, sum(p.realised_gain_base)::numeric(20, 4) as realised_gain
  from public.v_investment_positions p group by p.user_id
), income as (
  select t.user_id,
    sum(case when t.transaction_type = 'dividend' then t.base_amount - t.fee_base_amount - t.tax_base_amount else 0 end)::numeric(20, 4) as dividends,
    sum(case when t.transaction_type = 'interest' then t.base_amount - t.fee_base_amount - t.tax_base_amount else 0 end)::numeric(20, 4) as interest,
    sum(case when t.transaction_type in ('fee', 'tax') then t.base_amount else 0 end)::numeric(20, 4) as costs
  from public.investment_transactions t
  where t.user_id = auth.uid() and t.status = 'confirmed'
  group by t.user_id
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
  (coalesce(v.market_value, 0) - coalesce(c.contribution_base, 0))::numeric(20, 4) as unrealised_return,
  coalesce(r.realised_gain, 0)::numeric(20, 4) as realised_return,
  coalesce(i.dividends, 0)::numeric(20, 4) as dividends,
  coalesce(i.interest, 0)::numeric(20, 4) as interest,
  (coalesce(v.market_value, 0) + coalesce(r.realised_gain, 0) + coalesce(i.dividends, 0)
    + coalesce(i.interest, 0) - coalesce(c.contribution_base, 0) - coalesce(i.costs, 0))::numeric(20, 4) as total_return,
  coverage.valued_holdings, coverage.total_holdings
from current_base b cross join coverage
left join contributions c on c.user_id = auth.uid()
left join values_now v on v.user_id = auth.uid()
left join realised r on r.user_id = auth.uid()
left join income i on i.user_id = auth.uid()
where auth.uid() is not null;

create or replace view public.v_allocation_actual_vs_target
with (security_invoker = true) as
with actual as (
  select i.asset_class, sum(v.current_base_amount)::numeric(20, 4) as actual_value
  from public.v_investment_latest_valuation v
  join public.investment_assets i on i.user_id = v.user_id and i.id = v.investment_asset_id
  group by i.asset_class
), total as (
  select coalesce(sum(actual_value), 0)::numeric(20, 4) as total_value from actual
)
select t.user_id, t.asset_class, t.target_pct, coalesce(a.actual_value, 0)::numeric(20, 4) as actual_value,
  case when total.total_value > 0 then (coalesce(a.actual_value, 0) / total.total_value * 100)::numeric(8, 4) else 0 end as actual_pct,
  (case when total.total_value > 0 then coalesce(a.actual_value, 0) / total.total_value * 100 else 0 end - t.target_pct)::numeric(8, 4) as deviation_pct,
  total.total_value
from public.target_allocations t
left join actual a on a.asset_class = t.asset_class
cross join total
where t.user_id = auth.uid();

create or replace view public.v_provider_allocation
with (security_invoker = true) as
select a.user_id, p.id as provider_id, p.name as provider_name,
  coalesce(sum(v.current_base_amount), 0)::numeric(20, 4) as market_value,
  case when nullif((select sum(v2.current_base_amount) from public.v_investment_latest_valuation v2), 0) is null then 0
    else (sum(v.current_base_amount) / (select sum(v2.current_base_amount) from public.v_investment_latest_valuation v2) * 100)::numeric(8, 4)
  end as allocation_pct
from public.investment_accounts a
join public.investment_providers p on p.user_id = a.user_id and p.id = a.provider_id
left join public.v_investment_latest_valuation v on v.user_id = a.user_id and v.investment_account_id = a.id
where a.user_id = auth.uid()
group by a.user_id, p.id, p.name;

create or replace view public.v_currency_exposure
with (security_invoker = true) as
select i.currency, sum(v.current_base_amount)::numeric(20, 4) as market_value,
  case when nullif(sum(sum(v.current_base_amount)) over (), 0) is null then 0
    else (sum(v.current_base_amount) / sum(sum(v.current_base_amount)) over () * 100)::numeric(8, 4)
  end as exposure_pct
from public.v_investment_latest_valuation v
join public.investment_assets i on i.user_id = v.user_id and i.id = v.investment_asset_id
where v.user_id = auth.uid()
group by i.currency;

create or replace view public.v_contribution_monthly
with (security_invoker = true) as
select c.user_id, date_trunc('month', c.contribution_date)::date as month,
  c.source, sum(c.amount_usd)::numeric(20, 4) as amount_usd,
  count(*)::integer as contribution_count
from public.investment_contributions c
where c.user_id = auth.uid() and c.status = 'confirmed'
group by c.user_id, date_trunc('month', c.contribution_date)::date, c.source;

create or replace view public.v_investment_dividends
with (security_invoker = true) as
select t.user_id, t.id, t.investment_account_id, t.investment_asset_id, t.transaction_date,
  t.amount, t.currency, t.base_amount, t.base_currency, t.provider_ref as reference, t.notes
from public.investment_transactions t
where t.user_id = auth.uid() and t.status = 'confirmed' and t.transaction_type = 'dividend';

create or replace view public.v_portfolio_realised_history
with (security_invoker = true) as
select p.user_id, p.investment_account_id, p.investment_asset_id, p.symbol, p.asset_name,
  p.realised_gain_base, p.currency
from public.v_investment_positions p;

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
), totals as (
  select
    (coalesce((select sum(base_amount) from latest_assets), 0)
      + coalesce((select sum(current_base_amount) from public.v_investment_latest_valuation), 0))::numeric(18, 4) as total_assets,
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

create index investment_accounts_user_idx on public.investment_accounts(user_id, is_active);
create index investment_assets_user_class_idx on public.investment_assets(user_id, asset_class);
create index investment_transactions_account_date_idx on public.investment_transactions(user_id, investment_account_id, transaction_date, created_at);
create index investment_valuations_account_date_idx on public.investment_valuations(user_id, investment_account_id, valuation_date desc);
create index investment_contributions_user_date_idx on public.investment_contributions(user_id, contribution_date desc);
create index contribution_plans_user_idx on public.contribution_plans(user_id, is_active);

do $$
declare t text;
begin
  foreach t in array array['investment_providers','investment_accounts','investment_assets','target_allocations','contribution_targets','contribution_plans']
  loop
    execute format('create trigger %I_updated before update on public.%I for each row execute function public.set_updated_at()', t, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', t, t);
  end loop;
  foreach t in array array['investment_transactions','investment_contributions','investment_valuations']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', t, t);
  end loop;
end;
$$;

revoke all on public.investment_transactions, public.investment_contributions, public.investment_valuations from anon, authenticated;
grant select on public.investment_transactions, public.investment_contributions, public.investment_valuations to authenticated;
grant select, insert, update, delete on public.investment_providers, public.investment_accounts,
  public.investment_assets, public.target_allocations, public.contribution_targets, public.contribution_plans to authenticated;
grant select on public.v_investment_positions, public.v_investment_latest_valuation, public.v_portfolio_summary,
  public.v_allocation_actual_vs_target, public.v_provider_allocation, public.v_currency_exposure,
  public.v_contribution_progress, public.v_contribution_monthly, public.v_investment_dividends,
  public.v_portfolio_realised_history to authenticated;

revoke all on function public.rpc_record_investment_transaction(uuid, public.inv_tx_type, numeric, public.currency_code, date, uuid, numeric, numeric, numeric, numeric, text, text, text) from public, anon;
revoke all on function public.rpc_confirm_contribution(uuid, public.contribution_source, uuid) from public, anon;
revoke all on function public.rpc_transfer_to_investment(uuid, uuid) from public, anon;
revoke all on function public.rpc_reverse_investment_transaction(uuid, text) from public, anon;
grant execute on function public.rpc_record_investment_transaction(uuid, public.inv_tx_type, numeric, public.currency_code, date, uuid, numeric, numeric, numeric, numeric, text, text, text) to authenticated;
grant execute on function public.rpc_confirm_contribution(uuid, public.contribution_source, uuid) to authenticated;
grant execute on function public.rpc_transfer_to_investment(uuid, uuid) to authenticated;
grant execute on function public.rpc_reverse_investment_transaction(uuid, text) to authenticated;
