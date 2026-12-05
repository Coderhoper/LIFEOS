-- Extend the investment catalogue to cover the agreed asset universe.
-- Intellectual capital is tracked as a planned allocation here; it is not a tradable security.
alter type public.asset_class add value if not exists 'currency';
alter type public.asset_class add value if not exists 'real_estate';
alter type public.asset_class add value if not exists 'intellectual_capital';

-- Deleting a budget should detach its expenses without nulling the expense owner.
alter table public.expenses
  drop constraint if exists expenses_user_id_budget_id_fkey;

alter table public.expenses
  add constraint expenses_user_id_budget_id_fkey
  foreign key (user_id, budget_id)
  references public.monthly_budgets(user_id, id)
  on delete set null (budget_id);
