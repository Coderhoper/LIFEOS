create or replace function public.reject_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'Ledger entries are append-only; use rpc_reverse_ledger_entry to correct a posting'
    using errcode = '55000';
end;
$$;
