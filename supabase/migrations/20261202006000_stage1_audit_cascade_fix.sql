create or replace function public.audit_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  audit_user_id uuid;
begin
  if auth.uid() is not null then
    audit_user_id := auth.uid();
  elsif tg_op = 'DELETE' then
    select id into audit_user_id from auth.users where id = old.user_id;
  else
    audit_user_id := new.user_id;
  end if;

  insert into public.audit_logs(user_id, table_name, record_id, action, old_data, new_data)
  values (
    audit_user_id,
    tg_table_name,
    coalesce(new.id, old.id),
    tg_op,
    to_jsonb(old),
    to_jsonb(new)
  );
  return coalesce(new, old);
end;
$$;
