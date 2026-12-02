create table public.trading_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  broker text not null,
  masked_identifier text not null
    check (masked_identifier ~ '^[*xX-]{2,24}[[:alnum:]]{0,4}$'),
  account_type text not null default 'live'
    check (account_type in ('demo', 'live', 'prop', 'other')),
  currency public.currency_code not null,
  initial_balance numeric(18, 4) not null default 0 check (initial_balance >= 0),
  reported_equity numeric(18, 4) check (reported_equity is null or reported_equity >= 0),
  margin_used numeric(18, 4) check (margin_used is null or margin_used >= 0),
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.trading_instruments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9._-]{2,20}$'),
  base_currency public.currency_code not null,
  quote_currency public.currency_code not null,
  contract_size numeric(18, 4) not null default 100000 check (contract_size > 0),
  pip_size numeric(18, 8) not null default 0.0001 check (pip_size > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, symbol)
);

create table public.trading_strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  entry_rules text,
  exit_rules text,
  risk_rules text,
  instruments text[] not null default '{}',
  timeframes text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.forex_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null,
  instrument_id uuid not null,
  strategy_id uuid,
  direction public.trade_direction not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  session text not null default 'auto'
    check (session in ('auto', 'tokyo', 'london', 'london_new_york_overlap', 'new_york', 'sydney', 'other')),
  entry_price numeric(18, 8) not null check (entry_price > 0),
  exit_price numeric(18, 8) check (exit_price is null or exit_price > 0),
  stop_loss numeric(18, 8) check (stop_loss is null or stop_loss > 0),
  take_profit numeric(18, 8) check (take_profit is null or take_profit > 0),
  lots numeric(18, 6) not null default 1 check (lots > 0),
  contract_size numeric(18, 4) not null,
  quote_currency public.currency_code not null,
  commission numeric(18, 4) not null default 0 check (commission >= 0),
  swap numeric(18, 4) not null default 0 check (swap >= 0),
  gross_pl numeric(18, 4) generated always as (
    case when status = 'closed' and exit_price is not null then
      round((exit_price - entry_price) * lots * contract_size
        * case when direction = 'buy' then 1 else -1 end, 4)
    else null end
  ) stored,
  net_pl numeric(18, 4) generated always as (
    case when status = 'closed' and exit_price is not null then
      round((exit_price - entry_price) * lots * contract_size
        * case when direction = 'buy' then 1 else -1 end - commission - swap, 4)
    else null end
  ) stored,
  r_multiple numeric(18, 6) generated always as (
    case when status = 'closed' and exit_price is not null
      and stop_loss is not null and stop_loss <> entry_price then
      round(((exit_price - entry_price) * lots * contract_size
        * case when direction = 'buy' then 1 else -1 end - commission - swap)
        / (abs(entry_price - stop_loss) * lots * contract_size), 6)
    else null end
  ) stored,
  source_hash text,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id) references public.trading_accounts(user_id, id) on delete restrict,
  foreign key (user_id, instrument_id) references public.trading_instruments(user_id, id) on delete restrict,
  foreign key (user_id, strategy_id) references public.trading_strategies(user_id, id) on delete restrict,
  constraint forex_trade_close_shape check (
    (status = 'open' and closed_at is null and exit_price is null)
    or (status = 'closed' and closed_at is not null and exit_price is not null and closed_at >= opened_at)
  ),
  constraint forex_trade_stop_not_entry check (stop_loss is null or stop_loss <> entry_price),
  constraint forex_trade_stop_direction check (
    stop_loss is null
    or (direction = 'buy' and stop_loss < entry_price)
    or (direction = 'sell' and stop_loss > entry_price)
  ),
  constraint forex_trade_target_direction check (
    take_profit is null
    or (direction = 'buy' and take_profit > entry_price)
    or (direction = 'sell' and take_profit < entry_price)
  ),
  constraint forex_trade_source_hash_shape check (source_hash is null or source_hash ~ '^[a-f0-9]{32}$')
);

create unique index forex_trades_user_source_hash_idx
  on public.forex_trades(user_id, source_hash) where source_hash is not null;

create table public.trade_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  trade_id uuid not null,
  media_stage text not null check (media_stage in ('before', 'after')),
  object_path text not null,
  file_name text not null,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  file_size integer not null check (file_size > 0 and file_size <= 20971520),
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, object_path),
  foreign key (user_id, trade_id) references public.forex_trades(user_id, id) on delete cascade,
  check (split_part(object_path, '/', 1) = user_id::text)
);

create table public.trading_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  trade_id uuid,
  strategy_id uuid,
  entry_thesis text,
  execution_notes text,
  emotional_state text,
  lessons text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, trade_id) references public.forex_trades(user_id, id) on delete cascade,
  foreign key (user_id, strategy_id) references public.trading_strategies(user_id, id) on delete restrict
);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_name text not null,
  status text not null default 'processing' check (status in ('processing', 'completed', 'completed_with_errors')),
  imported_count integer not null default 0 check (imported_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  rejected_count integer not null default 0 check (rejected_count >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  batch_id uuid not null,
  row_number integer not null check (row_number > 0),
  source_hash text not null check (source_hash ~ '^[a-f0-9]{32}$'),
  raw_data jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'imported', 'duplicate', 'rejected')),
  error_message text,
  trade_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, batch_id, row_number),
  foreign key (user_id, batch_id) references public.import_batches(user_id, id) on delete cascade,
  foreign key (user_id, trade_id) references public.forex_trades(user_id, id) on delete restrict
);

create table public.forex_withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null,
  withdrawal_type text not null check (withdrawal_type in ('profit', 'capital_return')),
  status text not null default 'requested' check (status in ('requested', 'confirmed')),
  amount numeric(18, 4) not null check (amount > 0),
  currency public.currency_code not null,
  request_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  reference text,
  receipt_account_id uuid,
  receipt_amount numeric(18, 4) check (receipt_amount is null or receipt_amount > 0),
  receipt_currency public.currency_code,
  receipt_fee numeric(18, 4) not null default 0 check (receipt_fee >= 0),
  exchange_rate numeric(18, 8) check (exchange_rate is null or exchange_rate > 0),
  confirmed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id) references public.trading_accounts(user_id, id) on delete restrict,
  constraint forex_withdrawal_receipt_shape check (
    (status = 'requested' and receipt_account_id is null and receipt_amount is null
      and receipt_currency is null and exchange_rate is null and confirmed_at is null)
    or (status = 'confirmed' and receipt_account_id is not null and receipt_amount is not null
      and receipt_currency is not null and exchange_rate is not null and confirmed_at is not null)
  )
);

create unique index forex_withdrawals_reference_idx
  on public.forex_withdrawals(user_id, account_id, lower(reference))
  where reference is not null;

create table public.account_cash_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null,
  withdrawal_id uuid,
  movement_type text not null check (movement_type in ('deposit', 'withdrawal')),
  status text not null default 'confirmed' check (status in ('pending', 'confirmed')),
  amount numeric(18, 4) not null check (amount > 0),
  currency public.currency_code not null,
  movement_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  reference text,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id) references public.trading_accounts(user_id, id) on delete restrict,
  constraint account_movement_withdrawal_shape check (
    (movement_type = 'deposit' and withdrawal_id is null and status = 'confirmed')
    or (movement_type = 'withdrawal' and withdrawal_id is not null)
  )
);

create unique index account_cash_withdrawal_once_idx
  on public.account_cash_movements(user_id, withdrawal_id)
  where withdrawal_id is not null;

create table public.contribution_chain_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  forex_withdrawal_id uuid not null,
  receipt_confirmed_at timestamptz not null,
  investment_transfer_id uuid,
  investment_contribution_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, forex_withdrawal_id),
  unique (user_id, investment_transfer_id),
  unique (user_id, investment_contribution_id),
  foreign key (user_id, forex_withdrawal_id) references public.forex_withdrawals(user_id, id) on delete restrict,
  constraint contribution_chain_order check (
    (investment_contribution_id is null or investment_transfer_id is not null)
  )
);

create or replace function public.guard_contribution_chain_order()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.forex_withdrawals w
    where w.id = new.forex_withdrawal_id and w.user_id = new.user_id and w.status = 'confirmed'
  ) then
    raise exception 'A confirmed personal-account receipt is required before linking an investment contribution'
      using errcode = '22023';
  end if;
  if new.investment_contribution_id is not null and new.investment_transfer_id is null then
    raise exception 'Investment transfer must be recorded before contribution' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger contribution_chain_order_guard
before insert or update on public.contribution_chain_links
for each row execute function public.guard_contribution_chain_order();

alter table public.forex_withdrawals
  add constraint forex_withdrawal_personal_account_fk
  foreign key (user_id, receipt_account_id) references public.personal_accounts(user_id, id) on delete restrict;

alter table public.account_cash_movements
  add constraint account_cash_withdrawal_fk
  foreign key (user_id, withdrawal_id) references public.forex_withdrawals(user_id, id) on delete restrict;

create or replace function public.seed_trading_defaults(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_user_id is null then return; end if;
  insert into public.trading_instruments(user_id, symbol, base_currency, quote_currency, contract_size, pip_size)
  values
    (p_user_id, 'XAUUSD', 'USD', 'USD', 100, 0.01),
    (p_user_id, 'EURUSD', 'EUR', 'USD', 100000, 0.0001),
    (p_user_id, 'GBPUSD', 'GBP', 'USD', 100000, 0.0001)
  on conflict (user_id, symbol) do nothing;
  insert into public.trading_strategies(user_id, name)
  values (p_user_id, 'Candle Range Theory (CRT)')
  on conflict (user_id, name) do nothing;
end;
$$;

create or replace function public.seed_trading_defaults_after_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.seed_trading_defaults(new.user_id);
  return new;
end;
$$;

create trigger profiles_seed_trading_defaults
after insert on public.profiles
for each row execute function public.seed_trading_defaults_after_profile();

select public.seed_trading_defaults(user_id) from public.profiles;
revoke all on function public.seed_trading_defaults(uuid) from public, anon, authenticated;
revoke all on function public.seed_trading_defaults_after_profile() from public, anon, authenticated;

create or replace function public.prepare_forex_trade()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_instrument public.trading_instruments%rowtype;
  v_hour integer;
begin
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'Cannot create or change another user''s trade' using errcode = '42501';
  end if;
  select * into v_instrument from public.trading_instruments
    where user_id = new.user_id and id = new.instrument_id;
  if not found then
    raise exception 'Trading instrument not found' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' then
    new.contract_size := v_instrument.contract_size;
    new.quote_currency := v_instrument.quote_currency;
  elsif new.instrument_id is distinct from old.instrument_id then
    new.contract_size := v_instrument.contract_size;
    new.quote_currency := v_instrument.quote_currency;
  end if;
  if new.session = 'auto' then
    v_hour := extract(hour from new.opened_at at time zone 'UTC')::integer;
    new.session := case
      when v_hour between 0 and 6 then 'tokyo'
      when v_hour between 7 and 11 then 'london'
      when v_hour between 12 and 15 then 'london_new_york_overlap'
      when v_hour between 16 and 20 then 'new_york'
      else 'sydney'
    end;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'closed' and current_setting('lifeos.import_trades', true) is distinct from 'on' then
      raise exception 'Trades must be opened first and closed through rpc_close_trade' using errcode = '42501';
    end if;
  else
    if old.user_id <> new.user_id then
      raise exception 'Trade ownership cannot be changed' using errcode = '42501';
    end if;
    if old.status = 'closed' then
      raise exception 'Closed trades are immutable' using errcode = '55000';
    end if;
    if new.status = 'closed'
      and current_setting('lifeos.close_trade', true) is distinct from 'on'
      and current_setting('lifeos.import_trades', true) is distinct from 'on' then
      raise exception 'Close trades through rpc_close_trade' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger forex_trades_prepare
before insert or update on public.forex_trades
for each row execute function public.prepare_forex_trade();

create or replace function public.guard_forex_trade_delete()
returns trigger
language plpgsql
as $$
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  if old.status = 'closed' then
    raise exception 'Closed trades cannot be deleted' using errcode = '55000';
  end if;
  if auth.uid() is not null and old.user_id <> auth.uid() then
    raise exception 'Cannot delete another user''s trade' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger forex_trades_no_closed_delete
before delete on public.forex_trades
for each row execute function public.guard_forex_trade_delete();

create or replace view public.v_forex_equity_curve
with (security_invoker = true) as
with events as (
  select a.user_id, a.id as account_id, a.created_at::date as event_date, 0 as event_order,
    a.initial_balance::numeric(18, 4) as amount
  from public.trading_accounts a
  where a.user_id = auth.uid()
  union all
  select m.user_id, m.account_id, m.movement_date, 1,
    case when m.movement_type = 'deposit' then m.amount else -m.amount end
  from public.account_cash_movements m
  where m.user_id = auth.uid() and m.status = 'confirmed'
  union all
  select t.user_id, t.account_id, (t.closed_at at time zone 'Africa/Nairobi')::date, 2,
    round(t.net_pl * public.fn_rate(t.quote_currency, a.currency, (t.closed_at at time zone 'Africa/Nairobi')::date), 4)
  from public.forex_trades t
  join public.trading_accounts a on a.user_id = t.user_id and a.id = t.account_id
  where t.user_id = auth.uid() and t.status = 'closed'
), daily as (
  select user_id, account_id, event_date, sum(amount)::numeric(18, 4) as net_change
  from events
  group by user_id, account_id, event_date
)
select d.user_id, d.account_id, a.currency, d.event_date,
  sum(d.net_change) over (
    partition by d.user_id, d.account_id order by d.event_date
    rows between unbounded preceding and current row
  )::numeric(18, 4) as balance
from daily d
join public.trading_accounts a on a.user_id = d.user_id and a.id = d.account_id;

create or replace view public.v_forex_drawdown
with (security_invoker = true) as
with base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
), closed as (
  select t.user_id, t.id, t.closed_at,
    round(t.net_pl * public.fn_rate(t.quote_currency, base.currency, (t.closed_at at time zone 'Africa/Nairobi')::date), 4) as net_pl
  from public.forex_trades t cross join base
  where t.user_id = auth.uid() and t.status = 'closed'
), cumulative as (
  select closed.*,
    sum(net_pl) over (partition by user_id order by closed_at, id rows unbounded preceding) as cumulative_pl
  from closed
), peaks as (
  select cumulative.*,
    greatest(max(cumulative_pl) over (
      partition by user_id order by closed_at, id rows unbounded preceding
    ), 0)::numeric(18, 4) as high_water_mark
  from cumulative
)
select user_id, id as trade_id, closed_at, net_pl::numeric(18, 4), cumulative_pl::numeric(18, 4),
  high_water_mark, (high_water_mark - cumulative_pl)::numeric(18, 4) as drawdown,
  case when high_water_mark > 0 then round((high_water_mark - cumulative_pl) / high_water_mark * 100, 4) else null end as drawdown_pct
from peaks;

create or replace view public.v_forex_withdrawable_profit
with (security_invoker = true) as
with realised as (
  select t.user_id, t.account_id,
    sum(t.gross_pl * public.fn_rate(t.quote_currency, a.currency, (t.closed_at at time zone 'Africa/Nairobi')::date))::numeric(18, 4) as realised_gross_pl,
    sum((t.commission + t.swap) * public.fn_rate(t.quote_currency, a.currency, (t.closed_at at time zone 'Africa/Nairobi')::date))::numeric(18, 4) as trading_costs,
    sum(t.net_pl * public.fn_rate(t.quote_currency, a.currency, (t.closed_at at time zone 'Africa/Nairobi')::date))::numeric(18, 4) as realised_net_pl
  from public.forex_trades t
  join public.trading_accounts a on a.user_id = t.user_id and a.id = t.account_id
  where t.user_id = auth.uid() and t.status = 'closed'
  group by t.user_id, t.account_id
), reserved as (
  select w.user_id, w.account_id, sum(w.amount)::numeric(18, 4) as reserved_profit
  from public.forex_withdrawals w
  where w.user_id = auth.uid() and w.withdrawal_type = 'profit'
    and w.status in ('requested', 'confirmed')
  group by w.user_id, w.account_id
)
select a.user_id, a.id as account_id, a.name as account_name, a.currency,
  coalesce(r.realised_gross_pl, 0)::numeric(18, 4) as realised_gross_pl,
  coalesce(r.trading_costs, 0)::numeric(18, 4) as trading_costs,
  coalesce(r.realised_net_pl, 0)::numeric(18, 4) as realised_net_pl,
  coalesce(reserved.reserved_profit, 0)::numeric(18, 4) as reserved_profit,
  greatest(coalesce(r.realised_net_pl, 0) - coalesce(reserved.reserved_profit, 0), 0)::numeric(18, 4) as withdrawable_profit
from public.trading_accounts a
left join realised r on r.user_id = a.user_id and r.account_id = a.id
left join reserved on reserved.user_id = a.user_id and reserved.account_id = a.id
where a.user_id = auth.uid();

create or replace view public.v_forex_monthly_realised
with (security_invoker = true) as
with base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
)
select t.user_id,
  date_trunc('month', t.closed_at at time zone 'Africa/Nairobi')::date as month,
  base.currency,
  count(*)::integer as trade_count,
  sum(t.net_pl * public.fn_rate(t.quote_currency, base.currency, (t.closed_at at time zone 'Africa/Nairobi')::date))::numeric(18, 4) as net_pl
from public.forex_trades t cross join base
where t.user_id = auth.uid() and t.status = 'closed'
group by t.user_id, date_trunc('month', t.closed_at at time zone 'Africa/Nairobi')::date, base.currency;

create or replace view public.v_trading_account_balances
with (security_invoker = true) as
with latest as (
  select distinct on (user_id, account_id) user_id, account_id, balance
  from public.v_forex_equity_curve
  order by user_id, account_id, event_date desc
)
select a.user_id, a.id as account_id, a.name, a.broker, a.masked_identifier, a.account_type,
  a.currency, coalesce(l.balance, a.initial_balance)::numeric(18, 4) as balance,
  coalesce(a.reported_equity, l.balance, a.initial_balance)::numeric(18, 4) as equity,
  a.margin_used, a.reported_equity is not null as equity_reported,
  a.is_active
from public.trading_accounts a
left join latest l on l.user_id = a.user_id and l.account_id = a.id
where a.user_id = auth.uid();

create or replace view public.v_forex_trade_stats
with (security_invoker = true) as
with base as (
  select coalesce(
    (select s.base_currency from public.application_settings s where s.user_id = auth.uid()),
    (select p.base_currency from public.profiles p where p.user_id = auth.uid()),
    'KES'::public.currency_code
  ) as currency
), closed as (
  select t.id, t.user_id, t.instrument_id, t.strategy_id, t.session, t.r_multiple, t.closed_at,
    i.symbol, s.name as strategy_name,
    round(t.net_pl * public.fn_rate(t.quote_currency, base.currency, (t.closed_at at time zone 'Africa/Nairobi')::date), 4) as net_pl
  from public.forex_trades t
  join public.trading_instruments i on i.user_id = t.user_id and i.id = t.instrument_id
  left join public.trading_strategies s on s.user_id = t.user_id and s.id = t.strategy_id
  cross join base
  where t.user_id = auth.uid() and t.status = 'closed'
), totals as (
  select count(*)::integer as total_trades,
    count(*) filter (where net_pl > 0)::integer as wins,
    count(*) filter (where net_pl < 0)::integer as losses,
    count(*) filter (where net_pl = 0)::integer as breakeven,
    coalesce(sum(net_pl) filter (where net_pl > 0), 0)::numeric(18, 4) as gross_profit,
    coalesce(abs(sum(net_pl) filter (where net_pl < 0)), 0)::numeric(18, 4) as gross_loss,
    coalesce(sum(net_pl), 0)::numeric(18, 4) as net_pl,
    avg(net_pl) as expectancy,
    avg(net_pl) filter (where net_pl > 0) as average_win,
    abs(avg(net_pl) filter (where net_pl < 0)) as average_loss,
    avg(r_multiple) as average_r,
    count(*) filter (where net_pl > 0)::numeric / nullif(count(*), 0) * 100 as win_rate_pct
  from closed
), outcomes as (
  select closed.*,
    case when net_pl > 0 then 'win' when net_pl < 0 then 'loss' else 'breakeven' end as outcome,
    lag(case when net_pl > 0 then 'win' when net_pl < 0 then 'loss' else 'breakeven' end)
      over (order by closed_at, id) as previous_outcome
  from closed
), streaks as (
  select outcome, count(*)::integer as streak_length
  from (
    select outcomes.*,
      sum(case when previous_outcome is distinct from outcome then 1 else 0 end)
        over (order by closed_at, id) as streak_group
    from outcomes
  ) grouped
  group by outcome, streak_group
), pair_results as (
  select symbol, sum(net_pl)::numeric(18, 4) as net_pl
  from closed group by symbol
), session_results as (
  select session, sum(net_pl)::numeric(18, 4) as net_pl
  from closed group by session
), strategy_results as (
  select coalesce(strategy_name, 'Unassigned') as strategy_name,
    count(*)::integer as trade_count,
    sum(net_pl)::numeric(18, 4) as net_pl
  from closed group by coalesce(strategy_name, 'Unassigned')
)
select auth.uid() as user_id, base.currency,
  totals.total_trades, totals.wins, totals.losses, totals.breakeven,
  coalesce(totals.win_rate_pct, 0)::numeric(8, 4) as win_rate_pct,
  totals.average_win::numeric(18, 4) as average_win,
  totals.average_loss::numeric(18, 4) as average_loss,
  totals.gross_profit, totals.gross_loss,
  case when totals.gross_loss > 0 then round(totals.gross_profit / totals.gross_loss, 6) else null end as profit_factor,
  totals.net_pl, totals.expectancy::numeric(18, 4) as expectancy,
  coalesce((select max(drawdown) from public.v_forex_drawdown), 0)::numeric(18, 4) as max_drawdown,
  totals.average_r::numeric(18, 6) as average_r,
  coalesce((select max(streak_length) from streaks where outcome = 'win'), 0) as max_consecutive_wins,
  coalesce((select max(streak_length) from streaks where outcome = 'loss'), 0) as max_consecutive_losses,
  (select symbol from pair_results order by net_pl desc, symbol limit 1) as best_instrument,
  (select symbol from pair_results order by net_pl asc, symbol limit 1) as worst_instrument,
  (select session from session_results order by net_pl desc, session limit 1) as best_session,
  (select strategy_name from strategy_results order by net_pl desc, strategy_name limit 1) as best_strategy,
  coalesce((select jsonb_agg(to_jsonb(strategy_results) order by net_pl desc) from strategy_results), '[]'::jsonb) as strategy_performance
from totals cross join base
where auth.uid() is not null;

create or replace function public.record_closed_forex_trade_ledger(p_trade public.forex_trades)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_base_currency public.currency_code;
  v_rate numeric(18, 8);
  v_date date;
  v_cost numeric(18, 4);
begin
  if p_trade.status <> 'closed' then
    raise exception 'Only closed trades can be posted to the ledger' using errcode = '22023';
  end if;
  select coalesce(s.base_currency, p.base_currency)
    into v_base_currency
  from public.profiles p
  left join public.application_settings s on s.user_id = p.user_id
  where p.user_id = p_trade.user_id;
  if v_base_currency is null then
    raise exception 'Set a base currency before closing a trade' using errcode = 'P0001';
  end if;
  v_date := (p_trade.closed_at at time zone 'Africa/Nairobi')::date;
  v_rate := public.fn_rate(p_trade.quote_currency, v_base_currency, v_date);

  if p_trade.gross_pl > 0 then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, notes
    ) values (
      p_trade.user_id, 'forex_trades', p_trade.id, 'forex_realised_pl', 'forex_realised_pl',
      p_trade.gross_pl, p_trade.quote_currency, v_base_currency, v_rate,
      round(p_trade.gross_pl * v_rate, 4), v_date, 'Gross realised trade profit'
    ) on conflict (user_id, source_table, source_id, entry_type) do nothing;
  end if;
  v_cost := case when p_trade.gross_pl < 0
    then abs(p_trade.gross_pl) + p_trade.commission + p_trade.swap
    else p_trade.commission + p_trade.swap end;
  if v_cost > 0 then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, notes
    ) values (
      p_trade.user_id, 'forex_trades', p_trade.id, 'forex_cost', 'forex_cost',
      v_cost, p_trade.quote_currency, v_base_currency, v_rate,
      round(v_cost * v_rate, 4), v_date, 'Realised trade loss, commission, and swap'
    ) on conflict (user_id, source_table, source_id, entry_type) do nothing;
  end if;
end;
$$;

create or replace function public.rpc_close_trade(
  p_trade_id uuid,
  p_exit_price numeric,
  p_closed_at timestamptz default now(),
  p_commission numeric default 0,
  p_swap numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_trade public.forex_trades%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  if p_exit_price is null or p_exit_price <= 0 or p_closed_at is null
    or p_commission is null or p_commission < 0 or p_swap is null or p_swap < 0 then
    raise exception 'Exit price, close time, and non-negative costs are required' using errcode = '22023';
  end if;
  select * into v_trade from public.forex_trades
  where id = p_trade_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Open trade not found' using errcode = 'P0002';
  end if;
  if v_trade.status <> 'open' then
    raise exception 'Trade is already closed' using errcode = '22023';
  end if;
  perform set_config('lifeos.close_trade', 'on', true);
  update public.forex_trades set status = 'closed', exit_price = p_exit_price,
    closed_at = p_closed_at, commission = p_commission, swap = p_swap
  where id = p_trade_id and user_id = auth.uid()
  returning * into v_trade;
  perform set_config('lifeos.close_trade', 'off', true);
  perform public.record_closed_forex_trade_ledger(v_trade);
  return v_trade.id;
end;
$$;

create or replace function public.rpc_record_account_deposit(
  p_account_id uuid,
  p_amount numeric,
  p_movement_date date default (now() at time zone 'Africa/Nairobi')::date,
  p_reference text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account public.trading_accounts%rowtype;
  v_movement_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or p_movement_date is null then
    raise exception 'Deposit amount and date are required' using errcode = '22023';
  end if;
  select * into v_account from public.trading_accounts
  where id = p_account_id and user_id = auth.uid() and is_active
  for update;
  if not found then raise exception 'Active trading account not found' using errcode = 'P0002'; end if;
  insert into public.account_cash_movements(
    user_id, account_id, movement_type, status, amount, currency, movement_date, reference, notes
  ) values (
    auth.uid(), v_account.id, 'deposit', 'confirmed', p_amount, v_account.currency,
    p_movement_date, nullif(btrim(p_reference), ''), nullif(btrim(p_notes), '')
  ) returning id into v_movement_id;
  return v_movement_id;
end;
$$;

create or replace function public.rpc_request_forex_withdrawal(
  p_account_id uuid,
  p_amount numeric,
  p_withdrawal_type text default 'profit',
  p_request_date date default (now() at time zone 'Africa/Nairobi')::date,
  p_reference text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account public.trading_accounts%rowtype;
  v_available numeric(18, 4);
  v_balance numeric(18, 4);
  v_pending numeric(18, 4);
  v_withdrawal_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or p_request_date is null
    or p_withdrawal_type not in ('profit', 'capital_return') then
    raise exception 'Choose a valid withdrawal amount, type, and date' using errcode = '22023';
  end if;
  select * into v_account from public.trading_accounts
  where id = p_account_id and user_id = auth.uid()
  for update;
  if not found then raise exception 'Trading account not found' using errcode = 'P0002'; end if;

  if p_withdrawal_type = 'profit' then
    select withdrawable_profit into v_available
    from public.v_forex_withdrawable_profit where account_id = v_account.id;
    if p_amount > coalesce(v_available, 0) then
      raise exception 'Profit withdrawal exceeds the available withdrawable profit; tag capital returns separately'
        using errcode = '22023';
    end if;
  else
    select balance into v_balance from public.v_trading_account_balances where account_id = v_account.id;
    select coalesce(sum(amount), 0) into v_pending from public.account_cash_movements
    where user_id = auth.uid() and account_id = v_account.id
      and movement_type = 'withdrawal' and status = 'pending';
    if p_amount > greatest(coalesce(v_balance, 0) - coalesce(v_pending, 0), 0) then
      raise exception 'Capital return exceeds the unreserved account balance' using errcode = '22023';
    end if;
  end if;

  insert into public.forex_withdrawals(
    user_id, account_id, withdrawal_type, amount, currency, request_date, reference, notes
  ) values (
    auth.uid(), v_account.id, p_withdrawal_type, p_amount, v_account.currency,
    p_request_date, nullif(btrim(p_reference), ''), nullif(btrim(p_notes), '')
  ) returning id into v_withdrawal_id;
  insert into public.account_cash_movements(
    user_id, account_id, withdrawal_id, movement_type, status, amount, currency, movement_date, reference, notes
  ) values (
    auth.uid(), v_account.id, v_withdrawal_id, 'withdrawal', 'pending', p_amount,
    v_account.currency, p_request_date, nullif(btrim(p_reference), ''), nullif(btrim(p_notes), '')
  );
  return v_withdrawal_id;
end;
$$;

create or replace function public.rpc_confirm_withdrawal_receipt(
  p_withdrawal_id uuid,
  p_personal_account_id uuid,
  p_received_amount numeric,
  p_receipt_currency public.currency_code,
  p_fee_amount numeric,
  p_exchange_rate numeric
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_withdrawal public.forex_withdrawals%rowtype;
  v_personal_account public.personal_accounts%rowtype;
  v_base_currency public.currency_code;
  v_rate numeric(18, 8);
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_received_amount is null or p_received_amount <= 0 or p_fee_amount is null or p_fee_amount < 0
    or p_exchange_rate is null or p_exchange_rate <= 0 or p_receipt_currency is null then
    raise exception 'Receipt amount, currency, fee, and exchange rate are required' using errcode = '22023';
  end if;
  select * into v_withdrawal from public.forex_withdrawals
  where id = p_withdrawal_id and user_id = auth.uid()
  for update;
  if not found then raise exception 'Broker withdrawal request not found' using errcode = 'P0002'; end if;
  if v_withdrawal.status <> 'requested' then
    raise exception 'A receipt can only be confirmed once after the broker withdrawal is recorded'
      using errcode = '22023';
  end if;
  select * into v_personal_account from public.personal_accounts
  where id = p_personal_account_id and user_id = auth.uid()
  for key share;
  if not found then raise exception 'Personal receipt account not found' using errcode = '23503'; end if;
  if v_personal_account.currency <> p_receipt_currency then
    raise exception 'Receipt currency must match the selected personal account' using errcode = '22023';
  end if;
  select coalesce(s.base_currency, p.base_currency) into v_base_currency
  from public.profiles p
  left join public.application_settings s on s.user_id = p.user_id
  where p.user_id = auth.uid();
  if v_base_currency is null then raise exception 'Set a base currency before confirming a receipt' using errcode = 'P0001'; end if;
  v_rate := public.fn_rate(p_receipt_currency, v_base_currency, (now() at time zone 'Africa/Nairobi')::date);

  update public.forex_withdrawals set status = 'confirmed',
    receipt_account_id = p_personal_account_id,
    receipt_amount = p_received_amount,
    receipt_currency = p_receipt_currency,
    receipt_fee = p_fee_amount,
    exchange_rate = p_exchange_rate,
    confirmed_at = now()
  where id = v_withdrawal.id and user_id = auth.uid();
  update public.account_cash_movements set status = 'confirmed'
  where user_id = auth.uid() and withdrawal_id = v_withdrawal.id and status = 'pending';

  insert into public.ledger_entries(
    user_id, source_table, source_id, entry_type, economic_entry_type,
    amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
  ) values (
    auth.uid(), 'forex_withdrawals', v_withdrawal.id, 'forex_withdrawal_receipt', 'forex_withdrawal_receipt',
    p_received_amount, p_receipt_currency, v_base_currency, v_rate,
    round(p_received_amount * v_rate, 4), (now() at time zone 'Africa/Nairobi')::date,
    v_withdrawal.reference, 'Confirmed receipt to personal account'
  );
  if p_fee_amount > 0 then
    insert into public.ledger_entries(
      user_id, source_table, source_id, entry_type, economic_entry_type,
      amount, currency, base_currency, rate_to_base, base_amount, entry_date, reference, notes
    ) values (
      auth.uid(), 'forex_withdrawals', v_withdrawal.id, 'forex_cost', 'forex_cost',
      p_fee_amount, p_receipt_currency, v_base_currency, v_rate,
      round(p_fee_amount * v_rate, 4), (now() at time zone 'Africa/Nairobi')::date,
      v_withdrawal.reference, 'Forex withdrawal receipt fee'
    );
  end if;
  insert into public.contribution_chain_links(user_id, forex_withdrawal_id, receipt_confirmed_at)
  values (auth.uid(), v_withdrawal.id, now());
  return v_withdrawal.id;
end;
$$;

create or replace function public.rpc_import_trades(p_source_name text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_batch_id uuid;
  v_row jsonb;
  v_row_number integer := 0;
  v_hash text;
  v_trade_id uuid;
  v_trade public.forex_trades%rowtype;
  v_account_id uuid;
  v_instrument_id uuid;
  v_strategy_id uuid;
  v_imported integer := 0;
  v_duplicates integer := 0;
  v_rejected integer := 0;
  v_error text;
begin
  if v_user_id is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_source_name is null or btrim(p_source_name) = ''
    or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'A source name and at least one mapped trade row are required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Import batches are limited to 5,000 rows' using errcode = '22023';
  end if;
  insert into public.import_batches(user_id, source_name) values (v_user_id, btrim(p_source_name))
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_row_number := v_row_number + 1;
    v_hash := md5(v_row::text);
    insert into public.import_rows(user_id, batch_id, row_number, source_hash, raw_data)
    values (v_user_id, v_batch_id, v_row_number, v_hash, v_row);
    begin
      if jsonb_typeof(v_row) <> 'object' then raise exception 'Row must be an object'; end if;
      v_account_id := (v_row->>'account_id')::uuid;
      v_instrument_id := (v_row->>'instrument_id')::uuid;
      v_strategy_id := nullif(v_row->>'strategy_id', '')::uuid;
      if not exists (select 1 from public.trading_accounts where id = v_account_id and user_id = v_user_id) then
        raise exception 'Trading account does not belong to this user';
      end if;
      if not exists (select 1 from public.trading_instruments where id = v_instrument_id and user_id = v_user_id) then
        raise exception 'Instrument does not belong to this user';
      end if;
      if v_strategy_id is not null and not exists (
        select 1 from public.trading_strategies where id = v_strategy_id and user_id = v_user_id
      ) then raise exception 'Strategy does not belong to this user'; end if;

      perform set_config('lifeos.import_trades', 'on', true);
      insert into public.forex_trades(
        user_id, account_id, instrument_id, strategy_id, direction, status,
        opened_at, closed_at, session, entry_price, exit_price, stop_loss, take_profit,
        lots, commission, swap, source_hash, notes
      ) values (
        v_user_id, v_account_id, v_instrument_id, v_strategy_id,
        (v_row->>'direction')::public.trade_direction, 'closed',
        (v_row->>'opened_at')::timestamptz, (v_row->>'closed_at')::timestamptz,
        coalesce(nullif(v_row->>'session', ''), 'auto'),
        (v_row->>'entry_price')::numeric, (v_row->>'exit_price')::numeric,
        nullif(v_row->>'stop_loss', '')::numeric, nullif(v_row->>'take_profit', '')::numeric,
        coalesce(nullif(v_row->>'lots', '')::numeric, 1),
        coalesce(nullif(v_row->>'commission', '')::numeric, 0),
        coalesce(nullif(v_row->>'swap', '')::numeric, 0), v_hash,
        nullif(v_row->>'notes', '')
      )
      on conflict (user_id, source_hash) where source_hash is not null do nothing
      returning id into v_trade_id;
      perform set_config('lifeos.import_trades', 'off', true);

      if v_trade_id is null then
        update public.import_rows set status = 'duplicate'
        where user_id = v_user_id and batch_id = v_batch_id and row_number = v_row_number;
        v_duplicates := v_duplicates + 1;
      else
        select * into strict v_trade from public.forex_trades t
        where t.id = v_trade_id and t.user_id = v_user_id;
        perform public.record_closed_forex_trade_ledger(v_trade);
      end if;
    exception when others then
      perform set_config('lifeos.import_trades', 'off', true);
      v_trade_id := null;
      v_error := sqlerrm;
      update public.import_rows set status = 'rejected', error_message = left(v_error, 500)
      where user_id = v_user_id and batch_id = v_batch_id and row_number = v_row_number;
      v_rejected := v_rejected + 1;
    end;
    if v_trade_id is not null then
      update public.import_rows set status = 'imported', trade_id = v_trade_id
      where user_id = v_user_id and batch_id = v_batch_id and row_number = v_row_number;
      v_imported := v_imported + 1;
    end if;
    v_trade_id := null;
  end loop;

  update public.import_batches set
    status = case when v_rejected > 0 then 'completed_with_errors' else 'completed' end,
    imported_count = v_imported, duplicate_count = v_duplicates, rejected_count = v_rejected
  where id = v_batch_id and user_id = v_user_id;
  return jsonb_build_object(
    'batch_id', v_batch_id, 'imported', v_imported, 'duplicates', v_duplicates, 'rejected', v_rejected
  );
end;
$$;

create or replace function public.set_trading_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trading_accounts_updated before update on public.trading_accounts
for each row execute function public.set_trading_updated_at();
create trigger trading_instruments_updated before update on public.trading_instruments
for each row execute function public.set_trading_updated_at();
create trigger trading_strategies_updated before update on public.trading_strategies
for each row execute function public.set_trading_updated_at();
create trigger trading_journal_updated before update on public.trading_journal
for each row execute function public.set_trading_updated_at();

create index trading_accounts_user_idx on public.trading_accounts(user_id, is_active);
create index trading_instruments_user_symbol_idx on public.trading_instruments(user_id, symbol);
create index trading_strategies_user_idx on public.trading_strategies(user_id, is_active);
create index forex_trades_user_opened_idx on public.forex_trades(user_id, opened_at desc);
create index forex_trades_user_closed_idx on public.forex_trades(user_id, closed_at desc) where status = 'closed';
create index forex_trades_user_account_idx on public.forex_trades(user_id, account_id, status, closed_at desc);
create index trade_media_trade_idx on public.trade_media(user_id, trade_id);
create index trading_journal_trade_idx on public.trading_journal(user_id, trade_id, created_at desc);
create index import_rows_batch_idx on public.import_rows(user_id, batch_id, row_number);
create index forex_withdrawals_account_idx on public.forex_withdrawals(user_id, account_id, created_at desc);
create index account_cash_movements_account_idx on public.account_cash_movements(user_id, account_id, movement_date desc);

alter table public.trading_accounts enable row level security;
alter table public.trading_accounts force row level security;
alter table public.trading_instruments enable row level security;
alter table public.trading_instruments force row level security;
alter table public.trading_strategies enable row level security;
alter table public.trading_strategies force row level security;
alter table public.forex_trades enable row level security;
alter table public.forex_trades force row level security;
alter table public.trade_media enable row level security;
alter table public.trade_media force row level security;
alter table public.trading_journal enable row level security;
alter table public.trading_journal force row level security;
alter table public.import_batches enable row level security;
alter table public.import_batches force row level security;
alter table public.import_rows enable row level security;
alter table public.import_rows force row level security;
alter table public.forex_withdrawals enable row level security;
alter table public.forex_withdrawals force row level security;
alter table public.account_cash_movements enable row level security;
alter table public.account_cash_movements force row level security;
alter table public.contribution_chain_links enable row level security;
alter table public.contribution_chain_links force row level security;

do $$
declare
  t text;
begin
  foreach t in array array['trading_accounts','trading_instruments','trading_strategies','trade_media','trading_journal']
  loop
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', t, t);
  end loop;
  foreach t in array array['forex_trades']
  loop
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid() and status = ''open'')', t, t);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', t, t);
  end loop;
  foreach t in array array['account_cash_movements','import_batches','import_rows','forex_withdrawals','contribution_chain_links']
  loop
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', t, t);
  end loop;
end;
$$;

revoke all on public.account_cash_movements, public.import_batches, public.import_rows,
  public.forex_withdrawals, public.contribution_chain_links
  from anon, authenticated;
grant select on public.account_cash_movements, public.import_batches, public.import_rows,
  public.forex_withdrawals, public.contribution_chain_links to authenticated;
grant select, insert, update, delete on public.trading_accounts, public.trading_instruments,
  public.trading_strategies, public.trade_media, public.trading_journal to authenticated;
grant select, insert, update, delete on public.forex_trades to authenticated;
grant select on public.v_forex_trade_stats, public.v_forex_equity_curve, public.v_forex_drawdown,
  public.v_forex_withdrawable_profit, public.v_forex_monthly_realised,
  public.v_trading_account_balances to authenticated;

revoke all on function public.record_closed_forex_trade_ledger(public.forex_trades) from public, anon, authenticated;
revoke all on function public.rpc_close_trade(uuid, numeric, timestamptz, numeric, numeric) from public, anon;
revoke all on function public.rpc_record_account_deposit(uuid, numeric, date, text, text) from public, anon;
revoke all on function public.rpc_request_forex_withdrawal(uuid, numeric, text, date, text, text) from public, anon;
revoke all on function public.rpc_confirm_withdrawal_receipt(uuid, uuid, numeric, public.currency_code, numeric, numeric) from public, anon;
revoke all on function public.rpc_import_trades(text, jsonb) from public, anon;
grant execute on function public.rpc_close_trade(uuid, numeric, timestamptz, numeric, numeric) to authenticated;
grant execute on function public.rpc_record_account_deposit(uuid, numeric, date, text, text) to authenticated;
grant execute on function public.rpc_request_forex_withdrawal(uuid, numeric, text, date, text, text) to authenticated;
grant execute on function public.rpc_confirm_withdrawal_receipt(uuid, uuid, numeric, public.currency_code, numeric, numeric) to authenticated;
grant execute on function public.rpc_import_trades(text, jsonb) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('trade-media', 'trade-media', false, 20971520, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 20971520,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create policy trade_media_storage_read_own on storage.objects
for select using (bucket_id = 'trade-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy trade_media_storage_insert_own on storage.objects
for insert with check (bucket_id = 'trade-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy trade_media_storage_update_own on storage.objects
for update using (bucket_id = 'trade-media' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'trade-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy trade_media_storage_delete_own on storage.objects
for delete using (bucket_id = 'trade-media' and (storage.foldername(name))[1] = auth.uid()::text);
