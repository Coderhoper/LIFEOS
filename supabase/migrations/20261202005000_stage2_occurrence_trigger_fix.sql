create or replace function public.sync_activity_occurrence_state()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() <> new.user_id then
    raise exception 'Cannot change another user''s activity occurrence' using errcode = '42501';
  end if;

  if tg_table_name = 'recurrence_exceptions' then
    if new.exception_type = 'skip' then
      delete from public.activity_completions
      where user_id = new.user_id and activity_id = new.activity_id and occurrence_date = new.occurrence_date;
    end if;
  elsif tg_table_name = 'activity_completions' then
    if new.status = 'completed' then
      delete from public.recurrence_exceptions
      where user_id = new.user_id and activity_id = new.activity_id
        and occurrence_date = new.occurrence_date and exception_type = 'skip';
    end if;
  end if;
  return new;
end;
$$;
