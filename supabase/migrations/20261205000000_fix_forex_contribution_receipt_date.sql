-- Preserve the FX valuation date of the actual personal-account receipt.
-- A user may transfer the funds to an investment account days after receipt;
-- the contribution must still use the receipt-date exchange rate.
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
  v_receipt_date date;
  v_tx_id uuid;
  v_contribution_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  select * into v_withdrawal
  from public.forex_withdrawals
  where id = p_forex_withdrawal_id
    and user_id = auth.uid()
    and status = 'confirmed'
  for update;

  if not found then
    raise exception 'A confirmed Forex withdrawal receipt is required' using errcode = '22023';
  end if;

  if v_withdrawal.confirmed_at is null then
    raise exception 'The Forex receipt confirmation date is missing' using errcode = '22023';
  end if;

  v_receipt_date := (v_withdrawal.confirmed_at at time zone 'Africa/Nairobi')::date;

  select * into v_chain
  from public.contribution_chain_links
  where forex_withdrawal_id = v_withdrawal.id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Forex receipt contribution-chain link was not found' using errcode = 'P0002';
  end if;

  if v_chain.investment_transfer_id is not null
    or v_chain.investment_contribution_id is not null then
    raise exception 'This Forex receipt has already been transferred or counted' using errcode = '23505';
  end if;

  select * into v_account
  from public.investment_accounts
  where id = p_investment_account_id
    and user_id = auth.uid()
    and is_active;

  if not found then
    raise exception 'Active investment account not found' using errcode = 'P0002';
  end if;

  perform set_config('lifeos.investment_rpc', 'on', true);

  insert into public.investment_transactions(
    user_id, investment_account_id, transaction_type, transaction_date, amount, currency,
    verification_reference, provider_ref, notes
  ) values (
    auth.uid(), v_account.id, 'deposit', v_receipt_date,
    v_withdrawal.receipt_amount, v_withdrawal.receipt_currency,
    coalesce(v_withdrawal.reference, 'Forex withdrawal ' || v_withdrawal.id::text),
    'forex-withdrawal-' || v_withdrawal.id::text,
    'Transferred from confirmed Forex withdrawal receipt; valued at receipt-date FX rate'
  ) returning id into v_tx_id;

  perform set_config('lifeos.investment_rpc', 'off', true);

  update public.contribution_chain_links
  set investment_transfer_id = v_tx_id
  where id = v_chain.id and user_id = auth.uid();

  v_contribution_id := public.rpc_confirm_contribution(v_tx_id, 'forex_withdrawal', null);

  update public.contribution_chain_links
  set investment_contribution_id = v_contribution_id
  where id = v_chain.id and user_id = auth.uid();

  return jsonb_build_object(
    'investment_tx_id', v_tx_id,
    'contribution_id', v_contribution_id
  );
exception when others then
  perform set_config('lifeos.investment_rpc', 'off', true);
  raise;
end;
$$;
