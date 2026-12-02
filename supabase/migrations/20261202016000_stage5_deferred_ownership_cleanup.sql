alter table public.assets
  drop constraint assets_linked_investment_account_fk,
  add constraint assets_linked_investment_account_fk
    foreign key (user_id, linked_investment_account_id)
    references public.investment_accounts(user_id, id)
    on delete no action deferrable initially deferred;

alter table public.investment_accounts
  drop constraint investment_accounts_user_id_provider_id_fkey,
  add constraint investment_accounts_user_id_provider_id_fkey
    foreign key (user_id, provider_id)
    references public.investment_providers(user_id, id)
    on delete no action deferrable initially deferred;

alter table public.investment_transactions
  drop constraint investment_transactions_user_id_investment_account_id_fkey,
  add constraint investment_transactions_user_id_investment_account_id_fkey
    foreign key (user_id, investment_account_id)
    references public.investment_accounts(user_id, id)
    on delete no action deferrable initially deferred,
  drop constraint investment_transactions_user_id_investment_asset_id_fkey,
  add constraint investment_transactions_user_id_investment_asset_id_fkey
    foreign key (user_id, investment_asset_id)
    references public.investment_assets(user_id, id)
    on delete no action deferrable initially deferred;

alter table public.investment_valuations
  drop constraint investment_valuations_user_id_investment_asset_id_fkey,
  add constraint investment_valuations_user_id_investment_asset_id_fkey
    foreign key (user_id, investment_asset_id)
    references public.investment_assets(user_id, id)
    on delete no action deferrable initially deferred;

alter table public.investment_contributions
  drop constraint investment_contributions_user_id_investment_tx_id_fkey,
  add constraint investment_contributions_user_id_investment_tx_id_fkey
    foreign key (user_id, investment_tx_id)
    references public.investment_transactions(user_id, id)
    on delete no action deferrable initially deferred,
  drop constraint investment_contributions_user_id_income_transaction_id_fkey,
  add constraint investment_contributions_user_id_income_transaction_id_fkey
    foreign key (user_id, income_transaction_id)
    references public.income_transactions(user_id, id)
    on delete no action deferrable initially deferred,
  drop constraint investment_contributions_user_id_forex_withdrawal_id_fkey,
  add constraint investment_contributions_user_id_forex_withdrawal_id_fkey
    foreign key (user_id, forex_withdrawal_id)
    references public.forex_withdrawals(user_id, id)
    on delete no action deferrable initially deferred;

alter table public.contribution_chain_links
  drop constraint contribution_chain_investment_transfer_fk,
  add constraint contribution_chain_investment_transfer_fk
    foreign key (user_id, investment_transfer_id)
    references public.investment_transactions(user_id, id)
    on delete no action deferrable initially deferred,
  drop constraint contribution_chain_investment_contribution_fk,
  add constraint contribution_chain_investment_contribution_fk
    foreign key (user_id, investment_contribution_id)
    references public.investment_contributions(user_id, id)
    on delete no action deferrable initially deferred,
  drop constraint contribution_chain_links_user_id_forex_withdrawal_id_fkey,
  add constraint contribution_chain_links_user_id_forex_withdrawal_id_fkey
    foreign key (user_id, forex_withdrawal_id)
    references public.forex_withdrawals(user_id, id)
    on delete no action deferrable initially deferred;
