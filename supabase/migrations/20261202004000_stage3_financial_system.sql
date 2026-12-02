create type public.income_stage as enum ('expected', 'earned', 'received');
create type public.personal_account_type as enum ('checking', 'savings', 'cash', 'mobile_money', 'investment', 'other');
create type public.liability_category as enum ('mortgage', 'personal_loan', 'credit_card', 'other');

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_table text not null,
  source_id uuid not null,
  entry_type public.ledger_entry_type not null,
  economic_entry_type public.ledger_entry_type,
  amount numeric(18, 4) not null check (amount <> 0),
  currency public.currency_code not null,
  base_currency public.currency_code not null,
  rate_to_base numeric(18, 8) not null check (rate_to_base > 0),
  base_amount numeric(18, 4) not null check (base_amount <> 0),
  entry_date date not null,
  reference text,
  notes text,
  reversal_of_id uuid,
  adjusts_entry_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, source_table, source_id, entry_type),
  foreign key (user_id, reversal_of_id) references public.ledger_entries(user_id, id),
  foreign key (user_id, adjusts_entry_id) references public.ledger_entries(user_id, id),
  constraint ledger_reversal_shape check (
    (entry_type = 'reversal' and reversal_of_id is not null and base_amount < 0 and amount < 0)
    or (entry_type <> 'reversal' and reversal_of_id is null and base_amount > 0 and amount > 0)
  ),
  constraint ledger_adjustment_shape check (
    (entry_type = 'adjustment' and adjusts_entry_id is not null)
    or (entry_type <> 'adjustment' and adjusts_entry_id is null)
  )
);

create table public.personal_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  account_type public.personal_account_type not null default 'other',
  institution text,
  currency public.currency_code not null,
  opening_balance numeric(18, 4) not null default 0 check (opening_balance >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.fund_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount numeric(18, 4) not null check (amount > 0),
  currency public.currency_code not null,
  exchange_rate numeric(18, 8) not null default 1 check (exchange_rate > 0),
  transferred_on date not null default (now() at time zone 'Africa/Nairobi')::date,
  reference text,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, from_account_id) references public.personal_accounts(user_id, id) on delete restrict,
  foreign key (user_id, to_account_id) references public.personal_accounts(user_id, id) on delete restrict,
  constraint fund_transfers_distinct_accounts check (from_account_id <> to_account_id)
);

create table public.income_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  source_type text not null default 'other',
  payer text,
  expected_amount numeric(18, 4) check (expected_amount is null or expected_amount >= 0),
  expected_frequency text,
  currency public.currency_code not null default 'KES',
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.income_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  income_source_id uuid not null,
  stage public.income_stage not null,
  transaction_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  expected_date date,
  amount numeric(18, 4) not null check (amount > 0),
  currency public.currency_code not null,
  base_currency public.currency_code not null,
  rate_to_base numeric(18, 8) not null check (rate_to_base > 0),
  base_amount numeric(18, 4) not null check (base_amount > 0),
  reference text,
  notes text,
  withdrawable boolean not null default false,
  reinvested boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, income_source_id) references public.income_sources(user_id, id) on delete restrict
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category public.asset_class not null,
  description text,
  linked_investment_account_id uuid,
  acquired_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.asset_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset_id uuid not null,
  valuation_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  amount numeric(18, 4) not null check (amount >= 0),
  currency public.currency_code not null,
  base_currency public.currency_code not null,
  rate_to_base numeric(18, 8) not null default 1 check (rate_to_base > 0),
  base_amount numeric(18, 4) not null default 0 check (base_amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, asset_id, valuation_date),
  foreign key (user_id, asset_id) references public.assets(user_id, id) on delete cascade
);

create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category public.liability_category not null default 'other',
  creditor text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.liability_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  liability_id uuid not null,
  valuation_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  amount numeric(18, 4) not null check (amount >= 0),
  currency public.currency_code not null,
  base_currency public.currency_code not null,
  rate_to_base numeric(18, 8) not null default 1 check (rate_to_base > 0),
  base_amount numeric(18, 4) not null default 0 check (base_amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, liability_id, valuation_date),
  foreign key (user_id, liability_id) references public.liabilities(user_id, id) on delete cascade
);

create table public.net_worth_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  snapshot_date date not null,
  currency public.currency_code not null,
  total_assets numeric(18, 4) not null,
  total_liabilities numeric(18, 4) not null,
  net_worth numeric(18, 4) not null,
  created_at timestamptz not null default now(),
  unique (user_id, snapshot_date)
);

alter table public.application_settings
  add column monthly_snapshot_enabled boolean not null default false;

create or replace function public.audit_ledger_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.audit_logs(user_id, table_name, record_id, action, new_data)
  values (new.user_id, 'ledger_entries', new.id, 'INSERT', to_jsonb(new));
  return new;
end;
$$;

create or replace function public.reject_ledger_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Ledger entries are append-only; use rpc_reverse_ledger_entry to correct a posting'
    using errcode = '55000';
end;
$$;

create trigger ledger_entries_audit after insert on public.ledger_entries
for each row execute function public.audit_ledger_insert();
create trigger ledger_entries_no_update before update on public.ledger_entries
for each row execute function public.reject_ledger_mutation();
create trigger ledger_entries_no_delete before delete on public.ledger_entries
for each row execute function public.reject_ledger_mutation();

create or replace function public.set_valuation_base_amount()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_base_currency public.currency_code;
begin
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'Cannot record a valuation for another user' using errcode = '42501';
  end if;
  select coalesce(s.base_currency, p.base_currency)
    into v_base_currency
    from public.profiles p
    left join public.application_settings s on s.user_id = p.user_id
    where p.user_id = new.user_id;
  if v_base_currency is null then
    raise exception 'A base currency is required before recording valuations' using errcode = 'P0001';
  end if;
  new.base_currency := v_base_currency;
  new.rate_to_base := public.fn_rate(new.currency, v_base_currency, new.valuation_date);
  new.base_amount := round(new.amount * new.rate_to_base, 4);
  return new;
end;
$$;

create trigger asset_valuations_rate before insert or update
on public.asset_valuations for each row execute function public.set_valuation_base_amount();
create trigger liability_valuations_rate before insert or update
on public.liability_valuations for each row execute function public.set_valuation_base_amount();

create or replace function public.rpc_record_income(
  p_income_source_id uuid,
  p_stage public.income_stage,
  p_transaction_date date,
  p_expected_date date,
  p_amount numeric,
  p_currency public.currency_code,
  p_reference text default null,
  p_notes text default null,
  p_withdrawable boolean default false,
  p_reinvested boolean default false
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_base_currency public.currency_code;
  v_rate numeric(18, 8);
  v_base_amount numeric(18, 4);
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Income amount must be greater than zero' using errcode = '22023';
  end if;
  if p_transaction_date is null then
    raise exception 'Transaction date is required' using errcode = '22023';
  end if;
  perform 1 from public.income_sources
    where id = p_income_source_id and user_id = v_user_id and is_active
    for key share;
  if not found then
    raise exception 'Choose an active income source owned by this account' using errcode = '23503';
  end if;
  select coalesce(s.base_currency, p.base_currency)
    into v_base_currency
    from public.profiles p
    left join public.application_settings s on s.user_id = p.user_id
    where p.user_id = v_user_id;
  if v_base_currency is null then
    raise exception 'Set a base currency before recording income' using errcode = 'P0001';
  end if;
  v_rate := public.fn_rate(
    p_currency,
    v_base_currency,
    case when p_stage = 'expected' then coalesce(p_expected_date, p_transaction_date) else p_transaction_date end
  );
  v_base_amount := round(p_amount * v_rate, 4);

  insert into public.income_transactions(
    user_id, income_source_id, stage, transaction_date, expected_date,
    amount, currency, base_currency, rate_to_base, base_amount, reference, notes, withdrawable, reinvested
  ) values (
    v_user_id, p_income_source_id, p_stage, p_transaction_date, p_expected_date,
    p_amount, p_currency, v_base_currency, v_rate, v_base_amount, nullif(btrim(p_reference), ''),
    nullif(btrim(p_notes), ''), p_withdrawable, p_reinvested
  ) returning id into v_transaction_id;

  if p_stage in ('earned', 'received') then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
    ) values (
      v_user_id, 'income_transactions', v_transaction_id, 'income_earned', 'income_earned',
      p_amount, p_currency, v_base_currency, v_rate, v_base_amount, p_transaction_date, p_reference, p_notes
    );
  end if;
  if p_stage = 'received' then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
    ) values (
      v_user_id, 'income_transactions', v_transaction_id, 'income_received', 'income_received',
      p_amount, p_currency, v_base_currency, v_rate, v_base_amount, p_transaction_date, p_reference, p_notes
    );
  end if;
  return v_transaction_id;
end;
$$;

create or replace function public.rpc_mark_income_received(p_income_transaction_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_transaction public.income_transactions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  select * into v_transaction
    from public.income_transactions
    where id = p_income_transaction_id and user_id = auth.uid()
    for update;
  if not found then
    raise exception 'Income transaction not found' using errcode = 'P0002';
  end if;
  if v_transaction.stage = 'received' then
    raise exception 'Income transaction is already received' using errcode = '22023';
  end if;
  if v_transaction.stage = 'expected' then
    raise exception 'Mark expected income as earned before marking it received' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.ledger_entries
    where user_id = auth.uid() and source_table = 'income_transactions'
      and source_id = v_transaction.id and entry_type = 'income_earned'
  ) then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
    ) values (
      auth.uid(), 'income_transactions', v_transaction.id, 'income_earned', 'income_earned',
      v_transaction.amount, v_transaction.currency, v_transaction.base_currency, v_transaction.rate_to_base,
      v_transaction.base_amount, v_transaction.transaction_date, v_transaction.reference, v_transaction.notes
    );
  end if;
  insert into public.ledger_entries(
    user_id, source_table, source_id, entry_type, economic_entry_type,
    amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
  ) values (
    auth.uid(), 'income_transactions', v_transaction.id, 'income_received', 'income_received',
    v_transaction.amount, v_transaction.currency, v_transaction.base_currency, v_transaction.rate_to_base,
    v_transaction.base_amount, (now() at time zone 'Africa/Nairobi')::date, v_transaction.reference, v_transaction.notes
  );
  update public.income_transactions set stage = 'received' where id = v_transaction.id;
  return v_transaction.id;
end;
$$;

create or replace function public.rpc_mark_income_earned(
  p_income_transaction_id uuid,
  p_earned_date date default (now() at time zone 'Africa/Nairobi')::date
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_transaction public.income_transactions%rowtype;
  v_rate numeric(18, 8);
  v_base_amount numeric(18, 4);
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  select * into v_transaction
    from public.income_transactions
    where id = p_income_transaction_id and user_id = auth.uid()
    for update;
  if not found then
    raise exception 'Income transaction not found' using errcode = 'P0002';
  end if;
  if v_transaction.stage <> 'expected' then
    raise exception 'Only expected income can be marked earned' using errcode = '22023';
  end if;
  if p_earned_date is null then
    raise exception 'Earned date is required' using errcode = '22023';
  end if;
  v_rate := public.fn_rate(v_transaction.currency, v_transaction.base_currency, p_earned_date);
  v_base_amount := round(v_transaction.amount * v_rate, 4);
  insert into public.ledger_entries(
    user_id, source_table, source_id, entry_type, economic_entry_type,
    amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
  ) values (
    auth.uid(), 'income_transactions', v_transaction.id, 'income_earned', 'income_earned',
    v_transaction.amount, v_transaction.currency, v_transaction.base_currency, v_rate,
    v_base_amount, p_earned_date, v_transaction.reference, v_transaction.notes
  );
  update public.income_transactions
    set stage = 'earned', transaction_date = p_earned_date, rate_to_base = v_rate, base_amount = v_base_amount
    where id = v_transaction.id;
  return v_transaction.id;
end;
$$;

create or replace function public.rpc_reverse_ledger_entry(
  p_entry_id uuid,
  p_reason text,
  p_adjusted_amount numeric default null
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_original public.ledger_entries%rowtype;
  v_reversal_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A correction reason is required' using errcode = '22023';
  end if;
  if p_adjusted_amount is not null and p_adjusted_amount < 0 then
    raise exception 'Corrected amount cannot be negative' using errcode = '22023';
  end if;
  select * into v_original
    from public.ledger_entries
    where id = p_entry_id and user_id = auth.uid()
      and entry_type in ('income_earned', 'income_received')
    for update;
  if not found then
    raise exception 'Income ledger entry not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.ledger_entries where reversal_of_id = v_original.id) then
    raise exception 'Ledger entry has already been reversed' using errcode = '23505';
  end if;
  insert into public.ledger_entries(
    user_id, source_table, source_id, entry_type, economic_entry_type,
    amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes, reversal_of_id
  ) values (
    auth.uid(), 'ledger_entries', v_original.id, 'reversal', v_original.entry_type,
    -v_original.amount, v_original.currency, v_original.base_currency, v_original.rate_to_base, -v_original.base_amount,
    (now() at time zone 'Africa/Nairobi')::date, v_original.reference, btrim(p_reason), v_original.id
  ) returning id into v_reversal_id;

  if p_adjusted_amount is not null and p_adjusted_amount > 0 then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes, adjusts_entry_id
    ) values (
      auth.uid(), 'ledger_entries', v_original.id, 'adjustment', v_original.entry_type,
      p_adjusted_amount, v_original.currency, v_original.base_currency, v_original.rate_to_base,
      round(p_adjusted_amount * v_original.rate_to_base, 4), (now() at time zone 'Africa/Nairobi')::date,
      v_original.reference, btrim(p_reason), v_original.id
    );
  end if;
  return v_reversal_id;
end;
$$;

create or replace function public.rpc_take_net_worth_snapshot(
  p_snapshot_date date default (now() at time zone 'Africa/Nairobi')::date
)
returns public.net_worth_snapshots language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_current record;
  v_snapshot public.net_worth_snapshots%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  select * into v_current from public.v_net_worth_current where user_id = v_user_id;
  if not found then
    raise exception 'Current net worth is unavailable' using errcode = 'P0001';
  end if;
  insert into public.net_worth_snapshots(
    user_id, snapshot_date, currency, total_assets, total_liabilities, net_worth
  ) values (
    v_user_id, p_snapshot_date, v_current.currency, v_current.total_assets,
    v_current.total_liabilities, v_current.net_worth
  )
  on conflict (user_id, snapshot_date) do update set
    currency = excluded.currency,
    total_assets = excluded.total_assets,
    total_liabilities = excluded.total_liabilities,
    net_worth = excluded.net_worth
  returning * into v_snapshot;
  return v_snapshot;
end;
$$;

create or replace function public.rpc_take_monthly_net_worth_snapshots()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_setting record;
  v_snapshot_date date := date_trunc('month', now() at time zone 'Africa/Nairobi')::date - 1;
  v_assets numeric(18, 4);
  v_liabilities numeric(18, 4);
  v_currency public.currency_code;
  v_count integer := 0;
begin
  for v_setting in
    select s.user_id, coalesce(s.base_currency, p.base_currency) as base_currency
    from public.application_settings s
    left join public.profiles p on p.user_id = s.user_id
    where s.monthly_snapshot_enabled
  loop
    v_currency := v_setting.base_currency;
    if v_currency is null then
      raise exception 'User % has no base currency configured', v_setting.user_id;
    end if;
    select coalesce(sum(latest.base_amount), 0)::numeric(18, 4)
      into v_assets
      from (
        select distinct on (v.asset_id)
          case when v.base_currency = v_currency then v.base_amount
            else round(v.base_amount * public.fn_rate(v.base_currency, v_currency, v.valuation_date), 4) end as base_amount
        from public.asset_valuations v
        where v.user_id = v_setting.user_id and v.valuation_date <= v_snapshot_date
        order by v.asset_id, v.valuation_date desc, v.created_at desc
      ) latest;
    select coalesce(sum(latest.base_amount), 0)::numeric(18, 4)
      into v_liabilities
      from (
        select distinct on (v.liability_id)
          case when v.base_currency = v_currency then v.base_amount
            else round(v.base_amount * public.fn_rate(v.base_currency, v_currency, v.valuation_date), 4) end as base_amount
        from public.liability_valuations v
        where v.user_id = v_setting.user_id and v.valuation_date <= v_snapshot_date
        order by v.liability_id, v.valuation_date desc, v.created_at desc
      ) latest;
    insert into public.net_worth_snapshots(
      user_id, snapshot_date, currency, total_assets, total_liabilities, net_worth
    ) values (
      v_setting.user_id, v_snapshot_date, v_currency, v_assets, v_liabilities, v_assets - v_liabilities
    )
    on conflict (user_id, snapshot_date) do update set
      currency = excluded.currency,
      total_assets = excluded.total_assets,
      total_liabilities = excluded.total_liabilities,
      net_worth = excluded.net_worth;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.rpc_monthly_snapshots_available()
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare available boolean := false;
begin
  if to_regclass('cron.job') is null then return false; end if;
  execute 'select exists(select 1 from cron.job where jobname = $1)'
    into available using 'lifeos-net-worth-monthly';
  return available;
end;
$$;

create or replace view public.v_income_monthly
with (security_invoker = true) as
with base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid())
  ) as currency
), entries as (
  select l.entry_date, l.economic_entry_type,
    case when l.base_currency = base.currency then l.base_amount
      else round(l.base_amount * public.fn_rate(l.base_currency, base.currency, l.entry_date), 4) end as base_amount
  from public.ledger_entries l cross join base
  where l.user_id = auth.uid() and l.economic_entry_type in ('income_earned', 'income_received')
)
select date_trunc('month', entry_date)::date as month,
  coalesce(sum(base_amount) filter (where economic_entry_type = 'income_earned'), 0)::numeric(18, 4) as earned_base,
  coalesce(sum(base_amount) filter (where economic_entry_type = 'income_received'), 0)::numeric(18, 4) as received_base
from entries
group by date_trunc('month', entry_date)::date;

create or replace view public.v_income_annual
with (security_invoker = true) as
with base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid())
  ) as currency
), entries as (
  select l.entry_date, l.economic_entry_type,
    case when l.base_currency = base.currency then l.base_amount
      else round(l.base_amount * public.fn_rate(l.base_currency, base.currency, l.entry_date), 4) end as base_amount
  from public.ledger_entries l cross join base
  where l.user_id = auth.uid() and l.economic_entry_type in ('income_earned', 'income_received')
)
select extract(year from entry_date)::integer as year,
  coalesce(sum(base_amount) filter (where economic_entry_type = 'income_earned'), 0)::numeric(18, 4) as earned_base,
  coalesce(sum(base_amount) filter (where economic_entry_type = 'income_received'), 0)::numeric(18, 4) as received_base
from entries
group by extract(year from entry_date)::integer;

create or replace view public.v_income_expected_vs_actual
with (security_invoker = true) as
with expected as (
  select date_trunc('month', coalesce(t.expected_date, t.transaction_date))::date as month,
    sum(case when t.base_currency = base.currency then t.base_amount
      else round(t.base_amount * public.fn_rate(t.base_currency, base.currency, coalesce(t.expected_date, t.transaction_date)), 4) end)::numeric(18, 4) as expected_base
  from public.income_transactions t
  cross join (select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid())
  ) as currency) base
  where t.user_id = auth.uid() and t.stage = 'expected'
  group by date_trunc('month', coalesce(t.expected_date, t.transaction_date))::date
), actual as (
  select month, earned_base from public.v_income_monthly
)
select
  coalesce(expected.month, actual.month) as month,
  coalesce(expected.expected_base, 0)::numeric(18, 4) as expected_base,
  coalesce(actual.earned_base, 0)::numeric(18, 4) as earned_base
from expected full join actual on expected.month = actual.month;

create or replace view public.v_income_concentration
with (security_invoker = true) as
with economic_entries as (
  select l.user_id,
    case when l.source_table = 'income_transactions' then l.source_id else original.source_id end as transaction_id,
    case when l.base_currency = base.currency then l.base_amount
      else round(l.base_amount * public.fn_rate(l.base_currency, base.currency, l.entry_date), 4) end as base_amount
  from public.ledger_entries l
  cross join (select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid())
  ) as currency) base
  left join public.ledger_entries original on original.id = l.reversal_of_id or original.id = l.adjusts_entry_id
  where l.user_id = auth.uid()
    and l.economic_entry_type = 'income_earned'
    and l.entry_type in ('income_earned', 'reversal', 'adjustment')
), by_source as (
  select e.user_id, t.income_source_id, s.name as source_name, sum(e.base_amount)::numeric(18, 4) as earned_base
  from economic_entries e
  join public.income_transactions t on t.id = e.transaction_id and t.user_id = e.user_id
  join public.income_sources s on s.id = t.income_source_id and s.user_id = t.user_id
  group by e.user_id, t.income_source_id, s.name
), shares as (
  select by_source.*,
    case when sum(earned_base) over (partition by user_id) > 0
      then earned_base / sum(earned_base) over (partition by user_id)
      else 0 end as income_share
  from by_source
)
select shares.*,
  sum(power(income_share * 100, 2)) over (partition by user_id)::numeric(18, 4) as hhi
from shares;

create or replace view public.v_asset_valuations_current
with (security_invoker = true) as
select v.*,
  case when v.base_currency = base.currency then v.base_amount
    else round(v.base_amount * public.fn_rate(v.base_currency, base.currency, v.valuation_date), 4) end as current_base_amount
from public.asset_valuations v
cross join (select coalesce(
  (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
  (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
  'KES'::public.currency_code
) as currency) base
where v.user_id = auth.uid()
  and v.valuation_date <= (now() at time zone 'Africa/Nairobi')::date;

create or replace view public.v_liability_valuations_current
with (security_invoker = true) as
select v.*,
  case when v.base_currency = base.currency then v.base_amount
    else round(v.base_amount * public.fn_rate(v.base_currency, base.currency, v.valuation_date), 4) end as current_base_amount
from public.liability_valuations v
cross join (select coalesce(
  (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
  (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
  'KES'::public.currency_code
) as currency) base
where v.user_id = auth.uid()
  and v.valuation_date <= (now() at time zone 'Africa/Nairobi')::date;

create or replace view public.v_net_worth_snapshot_history
with (security_invoker = true) as
select snapshot.*,
  current_base.currency as current_currency,
  case when snapshot.currency = current_base.currency then snapshot.total_assets
    else round(snapshot.total_assets * public.fn_rate(snapshot.currency, current_base.currency, snapshot.snapshot_date), 4) end as current_total_assets,
  case when snapshot.currency = current_base.currency then snapshot.total_liabilities
    else round(snapshot.total_liabilities * public.fn_rate(snapshot.currency, current_base.currency, snapshot.snapshot_date), 4) end as current_total_liabilities,
  case when snapshot.currency = current_base.currency then snapshot.net_worth
    else round(snapshot.net_worth * public.fn_rate(snapshot.currency, current_base.currency, snapshot.snapshot_date), 4) end as current_net_worth
from public.net_worth_snapshots snapshot
cross join (select coalesce(
  (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
  (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
  'KES'::public.currency_code
) as currency) current_base
where snapshot.user_id = auth.uid();

create or replace view public.v_net_worth_current
with (security_invoker = true) as
with latest_assets as (
  select distinct on (asset_id) user_id, asset_id, current_base_amount as base_amount
  from public.v_asset_valuations_current
  order by asset_id, valuation_date desc, created_at desc
), latest_liabilities as (
  select distinct on (liability_id) user_id, liability_id, current_base_amount as base_amount
  from public.v_liability_valuations_current
  order by liability_id, valuation_date desc, created_at desc
), totals as (
  select
    coalesce((select sum(base_amount) from latest_assets), 0)::numeric(18, 4) as total_assets,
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

create index ledger_entries_user_date_idx on public.ledger_entries(user_id, entry_date desc);
create index ledger_entries_source_idx on public.ledger_entries(user_id, source_table, source_id);
create index income_sources_user_idx on public.income_sources(user_id, is_active);
create index income_transactions_user_date_idx on public.income_transactions(user_id, transaction_date desc);
create unique index income_transactions_reference_idx
  on public.income_transactions(user_id, income_source_id, lower(reference))
  where reference is not null;
create index personal_accounts_user_idx on public.personal_accounts(user_id);
create index fund_transfers_user_date_idx on public.fund_transfers(user_id, transferred_on desc);
create index assets_user_category_idx on public.assets(user_id, category);
create index asset_valuations_user_date_idx on public.asset_valuations(user_id, valuation_date desc);
create index liabilities_user_idx on public.liabilities(user_id);
create index liability_valuations_user_date_idx on public.liability_valuations(user_id, valuation_date desc);
create index net_worth_snapshots_user_date_idx on public.net_worth_snapshots(user_id, snapshot_date);

create trigger personal_accounts_updated before update on public.personal_accounts
for each row execute function public.set_updated_at();
create trigger income_sources_updated before update on public.income_sources
for each row execute function public.set_updated_at();
create trigger income_transactions_updated before update on public.income_transactions
for each row execute function public.set_updated_at();
create trigger assets_updated before update on public.assets
for each row execute function public.set_updated_at();
create trigger liabilities_updated before update on public.liabilities
for each row execute function public.set_updated_at();

alter table public.ledger_entries enable row level security;
alter table public.ledger_entries force row level security;
alter table public.personal_accounts enable row level security;
alter table public.personal_accounts force row level security;
alter table public.fund_transfers enable row level security;
alter table public.fund_transfers force row level security;
alter table public.income_sources enable row level security;
alter table public.income_sources force row level security;
alter table public.income_transactions enable row level security;
alter table public.income_transactions force row level security;
alter table public.assets enable row level security;
alter table public.assets force row level security;
alter table public.asset_valuations enable row level security;
alter table public.asset_valuations force row level security;
alter table public.liabilities enable row level security;
alter table public.liabilities force row level security;
alter table public.liability_valuations enable row level security;
alter table public.liability_valuations force row level security;
alter table public.net_worth_snapshots enable row level security;
alter table public.net_worth_snapshots force row level security;

create policy ledger_entries_select on public.ledger_entries
for select using (user_id = auth.uid());
create policy income_transactions_select on public.income_transactions
for select using (user_id = auth.uid());
create policy net_worth_snapshots_select on public.net_worth_snapshots
for select using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['personal_accounts','fund_transfers','income_sources','assets','asset_valuations','liabilities','liability_valuations']
  loop
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', t, t);
  end loop;
end;
$$;

revoke all on public.ledger_entries, public.income_transactions, public.net_worth_snapshots from anon, authenticated;
grant select on public.ledger_entries, public.income_transactions, public.net_worth_snapshots to authenticated;
grant select, insert, update, delete on public.personal_accounts, public.fund_transfers, public.income_sources,
  public.assets, public.asset_valuations, public.liabilities, public.liability_valuations to authenticated;
grant select on public.v_income_monthly, public.v_income_annual, public.v_income_expected_vs_actual,
  public.v_income_concentration, public.v_net_worth_current, public.v_asset_valuations_current,
  public.v_liability_valuations_current, public.v_net_worth_snapshot_history to authenticated;

revoke all on function public.rpc_record_income(uuid, public.income_stage, date, date, numeric, public.currency_code, text, text, boolean, boolean) from public, anon;
revoke all on function public.rpc_mark_income_received(uuid) from public, anon;
revoke all on function public.rpc_mark_income_earned(uuid, date) from public, anon;
revoke all on function public.rpc_reverse_ledger_entry(uuid, text, numeric) from public, anon;
revoke all on function public.rpc_take_net_worth_snapshot(date) from public, anon;
revoke all on function public.rpc_take_monthly_net_worth_snapshots() from public, anon, authenticated;
revoke all on function public.rpc_monthly_snapshots_available() from public, anon;
grant execute on function public.rpc_record_income(uuid, public.income_stage, date, date, numeric, public.currency_code, text, text, boolean, boolean) to authenticated;
grant execute on function public.rpc_mark_income_received(uuid) to authenticated;
grant execute on function public.rpc_mark_income_earned(uuid, date) to authenticated;
grant execute on function public.rpc_reverse_ledger_entry(uuid, text, numeric) to authenticated;
grant execute on function public.rpc_take_net_worth_snapshot(date) to authenticated;
grant execute on function public.rpc_monthly_snapshots_available() to authenticated;

do $$
begin
  if to_regclass('cron.job') is not null then
    execute $schedule$
      select cron.schedule(
        'lifeos-net-worth-monthly',
        '5 0 1 * *',
        'select public.rpc_take_monthly_net_worth_snapshots()'
      )
    $schedule$;
  end if;
end;
$$;
