create type public.activity_status as enum ('pending', 'completed', 'cancelled');
create type public.activity_occurrence_status as enum ('completed', 'skipped');
create type public.habit_status as enum ('active', 'paused', 'archived');
create type public.habit_frequency as enum ('daily', 'weekly', 'monthly', 'custom');

alter table public.goal_categories
  add constraint goal_categories_user_id_id_key unique (user_id, id);

alter table public.activity_categories
  add constraint activity_categories_user_id_id_key unique (user_id, id),
  add constraint activity_category_schema_object check (jsonb_typeof(field_schema) = 'object');

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid,
  parent_goal_id uuid,
  title text not null,
  description text,
  priority priority_level not null default 'medium',
  start_date date,
  deadline date,
  measure goal_measure not null default 'manual_percentage',
  target_value numeric(18, 4),
  target_currency currency_code,
  source_view text,
  manual_progress_pct numeric(5, 2),
  status goal_status not null default 'not_started',
  is_ambition boolean not null default false,
  ambition_label text,
  completed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  constraint goals_category_owner foreign key (user_id, category_id)
    references public.goal_categories(user_id, id),
  constraint goals_parent_owner foreign key (user_id, parent_goal_id)
    references public.goals(user_id, id),
  constraint goals_dates_valid check (deadline is null or start_date is null or deadline >= start_date),
  constraint goals_manual_progress_only check (
    manual_progress_pct is null or measure = 'manual_percentage'
  ),
  constraint goals_manual_progress_range check (
    manual_progress_pct is null or manual_progress_pct between 0 and 100
  ),
  constraint goals_financial_target_required check (
    measure <> 'financial_amount' or (target_value is not null and target_currency is not null)
  ),
  constraint goals_custom_target_required check (
    measure <> 'custom_numeric' or target_value is not null
  ),
  constraint goals_source_view_valid check (
    (measure = 'financial_amount' and source_view = 'v_contribution_progress')
    or (measure <> 'financial_amount' and source_view is null)
  ),
  constraint goals_ambition_label_valid check (is_ambition or ambition_label is null)
);

create table public.goal_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null,
  title text not null,
  description text,
  due_date date,
  status text not null default 'planned' check (status in ('planned', 'completed')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade
);

create table public.goal_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null,
  title text not null,
  description text,
  status task_status not null default 'todo',
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade
);

create table public.goal_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade
);

create table public.goal_progress_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null,
  source_type text not null check (source_type in ('manual_percentage', 'custom_numeric')),
  measured_value numeric(18, 4) not null check (measured_value >= 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade
);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid not null,
  title text not null,
  description text,
  activity_date date not null,
  starts_at timestamptz,
  ends_at timestamptz,
  duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),
  priority priority_level not null default 'medium',
  status activity_status not null default 'pending',
  recurrence_rule text,
  reminder_minutes integer check (reminder_minutes is null or reminder_minutes >= 0),
  goal_id uuid,
  goal_task_id uuid,
  project_id uuid,
  custom_fields jsonb not null default '{}'::jsonb,
  notes text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, category_id) references public.activity_categories(user_id, id),
  foreign key (user_id, goal_id) references public.goals(user_id, id),
  foreign key (user_id, goal_task_id) references public.goal_tasks(user_id, id),
  constraint activities_time_order check (ends_at is null or starts_at is null or ends_at >= starts_at),
  constraint activities_custom_fields_object check (jsonb_typeof(custom_fields) = 'object')
);

create table public.recurrence_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity_id uuid not null,
  occurrence_date date not null,
  exception_type text not null check (exception_type in ('skip', 'override')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_id, occurrence_date),
  foreign key (user_id, activity_id) references public.activities(user_id, id) on delete cascade,
  constraint recurrence_exception_time_order check (ends_at is null or starts_at is null or ends_at >= starts_at)
);

create table public.activity_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity_id uuid not null,
  occurrence_date date not null,
  status activity_occurrence_status not null default 'completed',
  duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),
  notes text,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_id, occurrence_date),
  foreign key (user_id, activity_id) references public.activities(user_id, id) on delete cascade
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  frequency habit_frequency not null default 'daily',
  days_of_week text[] not null default '{}',
  days_of_month smallint[] not null default '{}',
  start_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  status habit_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name),
  constraint habits_weekdays_valid check (
    days_of_week <@ array['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']::text[]
  ),
  constraint habits_monthdays_valid check (
    days_of_month <@ array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31]::smallint[]
  ),
  constraint habits_frequency_has_days check (
    (frequency not in ('weekly', 'custom') or cardinality(days_of_week) > 0)
    and (frequency <> 'monthly' or cardinality(days_of_month) > 0)
  )
);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id uuid not null,
  log_date date not null,
  completed boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, log_date),
  foreign key (user_id, habit_id) references public.habits(user_id, id) on delete cascade
);

create table public.habit_pauses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id uuid not null,
  starts_on date not null,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, habit_id) references public.habits(user_id, id) on delete cascade,
  constraint habit_pause_dates_valid check (ends_on is null or ends_on >= starts_on)
);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  recurrence_rule text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_time_order check (ends_at is null or ends_at >= starts_at)
);

alter table public.notification_rules
  add column event_type text,
  add column minutes_before integer not null default 10,
  add constraint notification_rules_minutes_valid check (minutes_before >= 0);

alter table public.notifications
  add column dedupe_key text,
  add column source_type text,
  add column source_id uuid,
  add column metadata jsonb not null default '{}'::jsonb;

create unique index notification_rules_user_event_idx
  on public.notification_rules(user_id, event_type) where event_type is not null;
create unique index notifications_user_dedupe_idx
  on public.notifications(user_id, dedupe_key) where dedupe_key is not null;

create index goals_user_status_deadline_idx on public.goals(user_id, status, deadline);
create index goals_parent_idx on public.goals(user_id, parent_goal_id);
create index goal_milestones_goal_date_idx on public.goal_milestones(user_id, goal_id, due_date);
create index goal_tasks_goal_status_idx on public.goal_tasks(user_id, goal_id, status);
create index goal_notes_goal_created_idx on public.goal_notes(user_id, goal_id, created_at desc);
create index goal_progress_log_goal_created_idx on public.goal_progress_log(user_id, goal_id, created_at desc);
create index activities_user_date_idx on public.activities(user_id, activity_date, starts_at);
create index activities_goal_idx on public.activities(user_id, goal_id);
create index recurrence_exceptions_activity_date_idx on public.recurrence_exceptions(user_id, activity_id, occurrence_date);
create index activity_completions_activity_date_idx on public.activity_completions(user_id, activity_id, occurrence_date desc);
create index habits_user_status_idx on public.habits(user_id, status);
create index habit_logs_user_date_idx on public.habit_logs(user_id, log_date desc);
create index habit_pauses_habit_dates_idx on public.habit_pauses(user_id, habit_id, starts_on, ends_on);
create unique index habit_pauses_one_open_per_habit_idx on public.habit_pauses(habit_id) where ends_on is null;
create index calendar_events_user_start_idx on public.calendar_events(user_id, starts_at);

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

  if tg_table_name = 'recurrence_exceptions' and new.exception_type = 'skip' then
    delete from public.activity_completions
    where user_id = new.user_id and activity_id = new.activity_id and occurrence_date = new.occurrence_date;
  elsif tg_table_name = 'activity_completions' and new.status = 'completed' then
    delete from public.recurrence_exceptions
    where user_id = new.user_id and activity_id = new.activity_id
      and occurrence_date = new.occurrence_date and exception_type = 'skip';
  end if;
  return new;
end;
$$;

create trigger recurrence_exception_sync_state
after insert or update of exception_type on public.recurrence_exceptions
for each row execute function public.sync_activity_occurrence_state();

create trigger activity_completion_sync_state
after insert or update of status on public.activity_completions
for each row execute function public.sync_activity_occurrence_state();
revoke all on function public.sync_activity_occurrence_state() from public, anon, authenticated;

create or replace function public.prevent_goal_cycle()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.parent_goal_id is null then
    return new;
  end if;
  if new.parent_goal_id = new.id then
    raise exception 'A goal cannot be its own parent' using errcode = '23514';
  end if;
  if exists (
    with recursive ancestors(id) as (
      select new.parent_goal_id
      union
      select g.parent_goal_id
      from public.goals g
      join ancestors a on a.id = g.id
      where g.user_id = new.user_id and g.parent_goal_id is not null
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'Goal hierarchy cannot contain a cycle' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger goals_prevent_cycle
before insert or update of parent_goal_id, user_id on public.goals
for each row execute function public.prevent_goal_cycle();

create or replace function public.validate_activity_goal_link()
returns trigger
language plpgsql
set search_path = public
as $$
declare task_goal_id uuid;
begin
  if new.goal_task_id is null then
    return new;
  end if;
  select t.goal_id into task_goal_id
  from public.goal_tasks t
  where t.id = new.goal_task_id and t.user_id = new.user_id;
  if task_goal_id is null then
    raise exception 'Linked goal task was not found for this user' using errcode = '23503';
  end if;
  if new.goal_id is not null and new.goal_id <> task_goal_id then
    raise exception 'Linked goal task must belong to the selected goal' using errcode = '23514';
  end if;
  new.goal_id := task_goal_id;
  return new;
end;
$$;

create trigger activities_validate_goal_link
before insert or update of goal_id, goal_task_id, user_id on public.activities
for each row execute function public.validate_activity_goal_link();

create or replace function public.record_goal_progress_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.completed_at := coalesce(new.completed_at, now());
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  if new.status = 'archived' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.archived_at := coalesce(new.archived_at, now());
  elsif new.status <> 'archived' then
    new.archived_at := null;
  end if;
  return new;
end;
$$;

create trigger goals_track_completion_and_archive
before insert or update of manual_progress_pct, status on public.goals
for each row execute function public.record_goal_progress_change();

create or replace function public.log_manual_goal_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.manual_progress_pct is not null
    and (tg_op = 'INSERT' or new.manual_progress_pct is distinct from old.manual_progress_pct) then
    insert into public.goal_progress_log(user_id, goal_id, source_type, measured_value)
    values(new.user_id, new.id, 'manual_percentage', new.manual_progress_pct);
  end if;
  return new;
end;
$$;

create trigger goals_log_manual_progress
after insert or update of manual_progress_pct on public.goals
for each row execute function public.log_manual_goal_progress();

create or replace function public.validate_goal_progress_log()
returns trigger
language plpgsql
set search_path = public
as $$
declare goal_measure public.goal_measure;
begin
  select g.measure into goal_measure from public.goals g
  where g.id = new.goal_id and g.user_id = new.user_id;
  if goal_measure is null then
    raise exception 'Goal was not found for this user' using errcode = '23503';
  end if;
  if (new.source_type = 'custom_numeric' and goal_measure <> 'custom_numeric')
    or (new.source_type = 'manual_percentage' and goal_measure <> 'manual_percentage') then
    raise exception 'Progress entries must match the goal measurement method' using errcode = '23514';
  end if;
  if new.source_type = 'manual_percentage' and new.measured_value > 100 then
    raise exception 'Manual progress must be between 0 and 100' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger goal_progress_log_validate
before insert or update on public.goal_progress_log
for each row execute function public.validate_goal_progress_log();

create or replace function public.complete_linked_goal_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare linked_task uuid;
begin
  if new.status = 'completed' then
    select a.goal_task_id into linked_task
    from public.activities a
    join public.goal_tasks t on t.id = a.goal_task_id and t.user_id = a.user_id
    join public.goals g on g.id = t.goal_id and g.user_id = t.user_id
    where a.id = new.activity_id and a.user_id = new.user_id
      and g.measure = 'completed_tasks';
    if linked_task is not null then
      update public.goal_tasks
      set status = 'completed', completed_at = coalesce(completed_at, new.completed_at)
      where id = linked_task and user_id = new.user_id;
    end if;
    update public.activities a
    set status = 'completed', completed_at = coalesce(a.completed_at, new.completed_at)
    where a.id = new.activity_id and a.user_id = new.user_id
      and a.recurrence_rule is null;
  end if;
  return new;
end;
$$;

create trigger activity_completion_updates_goal
after insert or update of status on public.activity_completions
for each row execute function public.complete_linked_goal_task();

create or replace function public.pause_habit(p_habit_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare local_today date := (now() at time zone 'Africa/Nairobi')::date;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  update public.habits
  set status = 'paused'
  where id = p_habit_id and user_id = auth.uid() and status = 'active';
  if not found then
    raise exception 'Active habit was not found' using errcode = 'P0002';
  end if;
  insert into public.habit_pauses(user_id, habit_id, starts_on)
  values(auth.uid(), p_habit_id, local_today)
  on conflict do nothing;
end;
$$;

create or replace function public.resume_habit(p_habit_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare local_today date := (now() at time zone 'Africa/Nairobi')::date;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  update public.habits
  set status = 'active'
  where id = p_habit_id and user_id = auth.uid() and status = 'paused';
  if not found then
    raise exception 'Paused habit was not found' using errcode = 'P0002';
  end if;
  update public.habit_pauses
  set ends_on = local_today
  where habit_id = p_habit_id and user_id = auth.uid() and ends_on is null;
end;
$$;
revoke all on function public.pause_habit(uuid), public.resume_habit(uuid) from public, anon;
grant execute on function public.pause_habit(uuid), public.resume_habit(uuid) to authenticated;

create or replace function public.ensure_stage2_seed(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  investment_category uuid;
  financial_category uuid;
begin
  if p_user_id is null then
    return;
  end if;
  insert into public.notification_rules(user_id, name, event_type, minutes_before, enabled, channel)
  values
    (p_user_id, 'Goal deadlines', 'goal_deadline', 1440, true, 'in_app'),
    (p_user_id, 'Goal milestones', 'goal_milestone', 1440, true, 'in_app'),
    (p_user_id, 'Activities', 'activity', 10, true, 'in_app'),
    (p_user_id, 'Habits', 'habit', 0, true, 'in_app'),
    (p_user_id, 'Personal events', 'personal_event', 10, true, 'in_app')
  on conflict do nothing;

  select id into investment_category from public.goal_categories
  where user_id = p_user_id and name = 'Investment';
  select id into financial_category from public.goal_categories
  where user_id = p_user_id and name = 'Financial';

  if not exists (
    select 1 from public.goals
    where user_id = p_user_id and title = 'Invest USD 10,000 in personal contributions'
  ) then
    insert into public.goals(
      user_id, category_id, title, priority, start_date, deadline, measure,
      target_value, target_currency, source_view, status
    ) values (
      p_user_id, investment_category, 'Invest USD 10,000 in personal contributions',
      'high', '2026-12-01', '2028-12-31', 'financial_amount',
      10000, 'USD', 'v_contribution_progress', 'active'
    );
  end if;
  if not exists (
    select 1 from public.goals
    where user_id = p_user_id and title = 'Forex monthly profit ambition USD 500'
  ) then
    insert into public.goals(
      user_id, category_id, title, priority, measure, target_value, target_currency,
      status, is_ambition, ambition_label
    ) values (
      p_user_id, financial_category, 'Forex monthly profit ambition USD 500',
      'medium', 'custom_numeric', 500, 'USD',
      'active', true, 'Ambition – not a guaranteed outcome'
    );
  end if;
end;
$$;
revoke all on function public.ensure_stage2_seed(uuid) from public, anon, authenticated;

create or replace function public.ensure_user_seed()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to initialize account data';
  end if;
  perform public.ensure_user_seed(auth.uid());
  perform public.ensure_stage2_seed(auth.uid());
end;
$$;
revoke all on function public.ensure_user_seed() from public, anon;
grant execute on function public.ensure_user_seed() to authenticated;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ensure_user_seed(new.id);
  perform public.ensure_stage2_seed(new.id);
  return new;
end;
$$;

select public.ensure_stage2_seed(id) from auth.users;

create or replace view public.v_contribution_progress
with (security_invoker = true)
as
select null::uuid as user_id,
       null::uuid as goal_id,
       null::numeric as amount,
       null::currency_code as currency
where false;

create or replace view public.v_goal_progress
with (security_invoker = true)
as
with local_clock as (
  select (now() at time zone 'Africa/Nairobi')::date as local_today
),
task_progress as (
  select t.user_id, t.goal_id,
         count(*) filter (where t.status = 'completed')::numeric as completed_count,
         count(*)::numeric as total_count
  from public.goal_tasks t
  group by t.user_id, t.goal_id
),
milestone_progress as (
  select m.user_id, m.goal_id,
         count(*) filter (where m.status = 'completed')::numeric as completed_count,
         count(*)::numeric as total_count
  from public.goal_milestones m
  group by m.user_id, m.goal_id
),
time_progress as (
  select a.user_id, a.goal_id,
         coalesce(sum(coalesce(c.duration_minutes, a.duration_minutes, 0)), 0)::numeric as total_minutes
  from public.activities a
  join public.activity_completions c on c.activity_id = a.id and c.status = 'completed'
  where a.goal_id is not null
  group by a.user_id, a.goal_id
),
custom_progress as (
  select distinct on (l.user_id, l.goal_id) l.user_id, l.goal_id, l.measured_value
  from public.goal_progress_log l
  where l.source_type = 'custom_numeric'
  order by l.user_id, l.goal_id, l.created_at desc, l.id desc
),
contribution_progress as (
  select user_id, goal_id, sum(amount) as amount, currency
  from public.v_contribution_progress
  group by user_id, goal_id, currency
)
select g.id as goal_id,
       g.user_id,
       g.title,
       g.description,
       g.parent_goal_id,
       g.category_id,
       g.priority,
       g.start_date,
       g.deadline,
       g.measure,
       g.target_value,
       g.target_currency,
       g.source_view,
       g.manual_progress_pct,
       g.status,
       g.is_ambition,
       g.ambition_label,
       case g.measure
         when 'financial_amount' then case
           when cp.goal_id is null or cp.currency <> g.target_currency then null
           else greatest(0, 100 * cp.amount / nullif(g.target_value, 0))
         end
         when 'completed_tasks' then coalesce(100 * tp.completed_count / nullif(tp.total_count, 0), 0)
         when 'milestone_completion' then coalesce(100 * mp.completed_count / nullif(mp.total_count, 0), 0)
         when 'time_spent' then coalesce(100 * timep.total_minutes / nullif(g.target_value, 0), 0)
         when 'manual_percentage' then coalesce(g.manual_progress_pct, 0)
         when 'custom_numeric' then coalesce(100 * customp.measured_value / nullif(g.target_value, 0), 0)
       end as progress_pct,
       (g.measure = 'financial_amount' and cp.goal_id is null) as waiting_for_data_source,
       (g.status = 'active' and g.deadline < local_clock.local_today
         and not (g.measure = 'financial_amount' and cp.goal_id is null)
         and case g.measure
           when 'financial_amount' then cp.goal_id is not null and cp.amount >= g.target_value
           when 'completed_tasks' then coalesce(tp.total_count, 0) > 0 and tp.completed_count = tp.total_count
           when 'milestone_completion' then coalesce(mp.total_count, 0) > 0 and mp.completed_count = mp.total_count
           when 'time_spent' then coalesce(timep.total_minutes, 0) >= coalesce(g.target_value, 0)
           when 'manual_percentage' then coalesce(g.manual_progress_pct, 0) >= 100
           when 'custom_numeric' then coalesce(customp.measured_value, 0) >= coalesce(g.target_value, 0)
         end is not true) as is_overdue,
       coalesce((g.status = 'active' and g.start_date is not null and g.deadline > local_clock.local_today
         and (case g.measure
           when 'financial_amount' then case when cp.currency = g.target_currency then 100 * cp.amount / nullif(g.target_value, 0) end
           when 'completed_tasks' then 100 * tp.completed_count / nullif(tp.total_count, 0)
           when 'milestone_completion' then 100 * mp.completed_count / nullif(mp.total_count, 0)
           when 'time_spent' then 100 * timep.total_minutes / nullif(g.target_value, 0)
           when 'manual_percentage' then g.manual_progress_pct
           when 'custom_numeric' then 100 * customp.measured_value / nullif(g.target_value, 0)
         end) < greatest(0, 100.0 * (local_clock.local_today - g.start_date)::numeric / nullif(g.deadline - g.start_date, 0) * 0.75)), false) as is_at_risk,
       g.created_at,
       g.updated_at
from public.goals g
cross join local_clock
left join task_progress tp on tp.user_id = g.user_id and tp.goal_id = g.id
left join milestone_progress mp on mp.user_id = g.user_id and mp.goal_id = g.id
left join time_progress timep on timep.user_id = g.user_id and timep.goal_id = g.id
left join custom_progress customp on customp.user_id = g.user_id and customp.goal_id = g.id
left join contribution_progress cp on cp.user_id = g.user_id and cp.goal_id = g.id
  and cp.currency = g.target_currency;

create or replace view public.v_activity_time
with (security_invoker = true)
as
select c.user_id,
       c.occurrence_date as activity_date,
       a.category_id,
       ac.name as category_name,
       count(*) filter (where c.status = 'completed')::integer as completed_count,
       coalesce(sum(coalesce(c.duration_minutes, a.duration_minutes, 0)) filter (where c.status = 'completed'), 0)::integer as duration_minutes
from public.activity_completions c
join public.activities a on a.id = c.activity_id and a.user_id = c.user_id
join public.activity_categories ac on ac.id = a.category_id and ac.user_id = a.user_id
group by c.user_id, c.occurrence_date, a.category_id, ac.name;

create or replace view public.v_habit_stats
with (security_invoker = true)
as
with local_clock as (
  select (now() at time zone 'Africa/Nairobi')::date as local_today
),
expected_days as (
  select h.id as habit_id, h.user_id, day_value::date as scheduled_date, local_clock.local_today,
         exists (
           select 1 from public.habit_logs l
           where l.habit_id = h.id and l.user_id = h.user_id
             and l.log_date = day_value::date and l.completed
         ) as completed
  from public.habits h
  cross join local_clock
  cross join lateral generate_series(
    h.start_date,
    local_clock.local_today,
    interval '1 day'
  ) as days(day_value)
  where h.status <> 'archived'
    and case h.frequency
      when 'daily' then true
      when 'weekly' then (case extract(dow from day_value)
        when 0 then 'SU' when 1 then 'MO' when 2 then 'TU' when 3 then 'WE'
        when 4 then 'TH' when 5 then 'FR' when 6 then 'SA' end) = any(h.days_of_week)
      when 'custom' then (case extract(dow from day_value)
        when 0 then 'SU' when 1 then 'MO' when 2 then 'TU' when 3 then 'WE'
        when 4 then 'TH' when 5 then 'FR' when 6 then 'SA' end) = any(h.days_of_week)
      when 'monthly' then extract(day from day_value)::smallint = any(h.days_of_month)
    end
    and not exists (
      select 1 from public.habit_pauses p
      where p.habit_id = h.id and p.user_id = h.user_id
        and day_value::date between p.starts_on and coalesce(p.ends_on, local_clock.local_today)
    )
),
recent_days as (
  select e.*,
         sum(case when e.completed then 0 else 1 end) over (
           partition by e.habit_id order by e.scheduled_date desc
           rows between unbounded preceding and current row
         ) as missed_from_latest
  from expected_days e
  where e.scheduled_date <= case
    when exists (
      select 1 from public.habit_logs l
      where l.habit_id = e.habit_id and l.user_id = e.user_id
        and l.log_date = e.local_today and l.completed
    ) then e.local_today
    else e.local_today - 1
  end
),
streaks as (
  select habit_id, user_id,
         count(*) filter (where completed and missed_from_latest = 0)::integer as current_streak
  from recent_days
  group by habit_id, user_id
),
consistency as (
  select e.habit_id, e.user_id,
         count(*) filter (where e.scheduled_date >= e.local_today - 6)::integer as expected_7d,
         count(*) filter (where e.scheduled_date >= e.local_today - 6 and e.completed)::integer as completed_7d,
         count(*) filter (where e.scheduled_date >= e.local_today - 29)::integer as expected_30d,
         count(*) filter (where e.scheduled_date >= e.local_today - 29 and e.completed)::integer as completed_30d
  from expected_days e
  group by e.habit_id, e.user_id
)
select h.id as habit_id,
       h.user_id,
       coalesce(s.current_streak, 0) as current_streak,
       coalesce(c.completed_7d, 0) as completed_7d,
       coalesce(c.expected_7d, 0) as expected_7d,
       coalesce(100.0 * c.completed_7d / nullif(c.expected_7d, 0), 0) as consistency_7d,
       coalesce(c.completed_30d, 0) as completed_30d,
       coalesce(c.expected_30d, 0) as expected_30d,
       coalesce(100.0 * c.completed_30d / nullif(c.expected_30d, 0), 0) as consistency_30d,
       max(l.log_date) filter (where l.completed) as last_completed_on
from public.habits h
left join streaks s on s.habit_id = h.id and s.user_id = h.user_id
left join consistency c on c.habit_id = h.id and c.user_id = h.user_id
left join public.habit_logs l on l.habit_id = h.id and l.user_id = h.user_id
group by h.id, h.user_id, s.current_streak, c.completed_7d, c.expected_7d, c.completed_30d, c.expected_30d;

create or replace view public.v_calendar
with (security_invoker = true)
as
select g.user_id, g.id as event_id, g.title, g.deadline::timestamp at time zone 'Africa/Nairobi' as starts_at,
       null::timestamptz as ends_at, true as all_day, 'goal_deadline'::text as source, null::integer as reminder_minutes,
       g.id as source_id, g.status::text as status, null::text as recurrence_rule
from public.goals g
where g.deadline is not null and g.status not in ('cancelled', 'archived')
union all
select m.user_id, m.id, m.title, m.due_date::timestamp at time zone 'Africa/Nairobi',
       null::timestamptz, true, 'goal_milestone', null::integer, m.id, m.status, null::text
from public.goal_milestones m
where m.due_date is not null and m.status <> 'completed'
union all
select a.user_id, a.id, a.title,
       coalesce(a.starts_at, a.activity_date::timestamp at time zone 'Africa/Nairobi'),
       a.ends_at, false, 'activity', a.reminder_minutes, a.id, a.status::text, a.recurrence_rule
from public.activities a
where a.status <> 'cancelled'
union all
select h.user_id, h.id, h.name,
       h.start_date::timestamp at time zone 'Africa/Nairobi',
       null::timestamptz, true, 'habit', null::integer, h.id, h.status::text,
       case h.frequency
         when 'daily' then 'FREQ=DAILY'
         when 'weekly' then 'FREQ=WEEKLY;BYDAY=' || array_to_string(h.days_of_week, ',')
         when 'custom' then 'FREQ=WEEKLY;BYDAY=' || array_to_string(h.days_of_week, ',')
         when 'monthly' then 'FREQ=MONTHLY;BYMONTHDAY=' || array_to_string(h.days_of_month, ',')
       end
from public.habits h
where h.status <> 'archived'
union all
select e.user_id, e.id, e.title, e.starts_at, e.ends_at, e.all_day, 'personal_event', null::integer, e.id, 'scheduled', e.recurrence_rule
from public.calendar_events e;

create or replace function public.dispatch_due_notifications()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare inserted_count integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role is required to dispatch notifications' using errcode = '42501';
  end if;

  with due_events as (
    select c.user_id, c.title, c.source, c.source_id, c.starts_at,
           coalesce(c.reminder_minutes, r.minutes_before) as minutes_before,
           c.source || ':' || c.source_id::text || ':' || c.starts_at::text || ':' ||
             coalesce(c.reminder_minutes, r.minutes_before)::text as dedupe_key
    from public.v_calendar c
    join public.notification_rules r on r.user_id = c.user_id
      and r.event_type = c.source and r.enabled and r.channel = 'in_app'
    where c.starts_at >= now() + make_interval(mins => coalesce(c.reminder_minutes, r.minutes_before))
      and c.starts_at < now() + make_interval(mins => coalesce(c.reminder_minutes, r.minutes_before) + 5)
  )
  insert into public.notifications(user_id, title, body, channel, source_type, source_id, dedupe_key, metadata)
  select user_id, title || ' reminder', 'Upcoming ' || replace(source, '_', ' ') || ' at ' || starts_at,
         'in_app', source, source_id, dedupe_key,
         jsonb_build_object('starts_at', starts_at, 'minutes_before', minutes_before)
  from due_events
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics inserted_count = row_count;

  update public.integration_status
  set status = 'connected', heartbeat_at = now(), updated_at = now()
  where integration = 'scheduler';
  return inserted_count;
end;
$$;
revoke all on function public.dispatch_due_notifications() from public, anon, authenticated;
grant execute on function public.dispatch_due_notifications() to service_role;

do $$
declare
  project_url text;
  service_role_key text;
  cron_command text;
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
    then execute 'create extension if not exists pg_cron with schema pg_catalog';
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net')
    then execute 'create extension if not exists pg_net with schema extensions';
  end if;

  if to_regclass('cron.job') is null
    or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null
    or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;

  execute $query$
    select max(decrypted_secret) filter (where name = 'lifeos_project_url'),
           max(decrypted_secret) filter (where name = 'lifeos_service_role_key')
    from vault.decrypted_secrets
    where name in ('lifeos_project_url', 'lifeos_service_role_key')
  $query$ into project_url, service_role_key;

  if project_url is null or service_role_key is null then
    return;
  end if;

  cron_command := format(
    'select net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb);',
    rtrim(project_url, '/') || '/functions/v1/notifications-dispatch',
    jsonb_build_object('Authorization', 'Bearer ' || service_role_key, 'Content-Type', 'application/json')::text,
    '{}'::text
  );
  if exists (select 1 from cron.job where jobname = 'lifeos-notifications-dispatch') then
    perform cron.unschedule('lifeos-notifications-dispatch');
  end if;
  perform cron.schedule('lifeos-notifications-dispatch', '*/5 * * * *', cron_command);
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'goals', 'goal_milestones', 'goal_tasks', 'goal_notes', 'goal_progress_log',
    'activities', 'recurrence_exceptions', 'activity_completions',
    'habits', 'habit_logs', 'habit_pauses', 'calendar_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('alter table public.%I force row level security', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('revoke all on public.%I from anon', table_name);
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', table_name, table_name);
    execute format('create trigger %I_set_updated before update on public.%I for each row execute function public.set_updated_at()', table_name || '_updated', table_name);
  end loop;
end;
$$;

grant select, insert, update, delete on public.notifications, public.notification_rules to authenticated;
revoke all on public.notifications, public.notification_rules from anon;
revoke all on public.v_contribution_progress, public.v_goal_progress, public.v_activity_time, public.v_habit_stats, public.v_calendar from public, anon;
grant select on public.v_contribution_progress, public.v_goal_progress, public.v_activity_time, public.v_habit_stats, public.v_calendar to authenticated;
