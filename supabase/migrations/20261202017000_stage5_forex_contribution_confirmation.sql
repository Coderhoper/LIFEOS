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
  v_forex_withdrawal_id uuid;
  v_usd_rate numeric(18, 8);
  v_base_rate numeric(18, 8);
  v_base_currency public.currency_code;
begin
  if auth.uid() is null then raise exception 'Authentication is required' using errcode = '42501'; end if;
  if p_source is null then raise exception 'A contribution source is required' using errcode = '22023'; end if;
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

  if p_source = 'forex_withdrawal' then
    select c.forex_withdrawal_id into v_forex_withdrawal_id
    from public.contribution_chain_links c
    join public.forex_withdrawals w
      on w.user_id = c.user_id and w.id = c.forex_withdrawal_id and w.status = 'confirmed'
    where c.user_id = auth.uid() and c.investment_transfer_id = v_tx.id
      and c.receipt_confirmed_at is not null and c.investment_contribution_id is null;
    if v_forex_withdrawal_id is null or p_income_transaction_id is not null then
      raise exception 'Forex contributions require a confirmed, unused withdrawal chain' using errcode = '22023';
    end if;
  elsif p_source in ('salary', 'software_income', 'freelancing', 'business') then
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
    amount_usd, base_currency, base_rate, base_amount, income_transaction_id, forex_withdrawal_id
  ) values (
    auth.uid(), v_tx.id, p_source, v_tx.transaction_date, v_tx.amount, v_tx.currency, v_usd_rate,
    round(v_tx.amount * v_usd_rate, 4), v_base_currency, v_base_rate,
    round(v_tx.amount * v_base_rate, 4), p_income_transaction_id, v_forex_withdrawal_id
  ) returning id into v_contribution_id;
  return v_contribution_id;
end;
$$;
