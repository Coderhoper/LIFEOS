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
