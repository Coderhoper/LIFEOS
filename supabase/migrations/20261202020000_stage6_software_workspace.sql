create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  objectives text,
  tech_stack text[] not null default '{}',
  status text not null default 'planned' check (status in ('planned', 'active', 'on_hold', 'completed', 'archived')),
  start_date date,
  end_date date,
  github_url text,
  deployment_url text,
  challenges text,
  lessons_learned text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  title text not null,
  description text,
  due_date date,
  status text not null default 'planned' check (status in ('planned', 'completed')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade
);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  title text not null,
  description text,
  status public.task_status not null default 'backlog',
  priority public.priority_level not null default 'medium',
  assignee text,
  due_date date,
  estimated_hours numeric(8, 2) check (estimated_hours is null or estimated_hours >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, project_id, id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade
);

create table public.task_dependencies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  task_id uuid not null,
  depends_on_task_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, task_id, depends_on_task_id),
  check (task_id <> depends_on_task_id),
  foreign key (user_id, project_id, task_id)
    references public.project_tasks(user_id, project_id, id) on delete cascade,
  foreign key (user_id, project_id, depends_on_task_id)
    references public.project_tasks(user_id, project_id, id) on delete cascade
);

create table public.learning_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic text not null,
  skill_id uuid,
  related_project_id uuid,
  objective text,
  planned_hours numeric(8, 2) not null default 0 check (planned_hours >= 0),
  resource_url text,
  exercises text,
  completion_pct numeric(5, 2) not null default 0 check (completion_pct between 0 and 100),
  proficiency smallint check (proficiency between 0 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, topic),
  foreign key (user_id, skill_id) references public.skills(user_id, id) on delete cascade,
  foreign key (user_id, related_project_id) references public.projects(user_id, id) on delete cascade
);

create table public.learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  learning_record_id uuid not null,
  project_id uuid,
  task_id uuid,
  goal_id uuid,
  started_at timestamptz not null default now(),
  duration_minutes integer not null check (duration_minutes between 1 and 10080),
  notes text,
  created_at timestamptz not null default now(),
  foreign key (user_id, learning_record_id) references public.learning_records(user_id, id) on delete cascade,
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade,
  foreign key (user_id, project_id, task_id) references public.project_tasks(user_id, project_id, id) on delete cascade,
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade,
  check (task_id is null or project_id is not null)
);

create table public.goal_projects (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null,
  project_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (goal_id, project_id),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade,
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade
);

create table public.project_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  media_kind text not null check (media_kind in ('screenshot', 'document')),
  object_path text not null unique,
  file_name text not null,
  content_type text not null,
  file_size bigint not null check (file_size between 1 and 20971520),
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade,
  check (split_part(object_path, '/', 1) = user_id::text)
);

alter table public.skill_projects
  add constraint skill_projects_project_owner
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade;

create or replace function public.ensure_stage6_seed(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_user_id is null then
    return;
  end if;

  insert into public.projects(user_id, name)
  values
    (p_user_id, 'LIFEOS'),
    (p_user_id, 'Business Management System'),
    (p_user_id, 'Internal Company Communication and Issue Management System'),
    (p_user_id, 'Billionaire Trader Academy')
  on conflict (user_id, name) do nothing;
end;
$$;
revoke all on function public.ensure_stage6_seed(uuid) from public, anon, authenticated;

create or replace function public.ensure_user_seed()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to initialize account data';
  end if;
  perform public.ensure_user_seed(auth.uid());
  perform public.ensure_stage2_seed(auth.uid());
  perform public.ensure_stage6_seed(auth.uid());
end;
$$;
revoke all on function public.ensure_user_seed() from public, anon;
grant execute on function public.ensure_user_seed() to authenticated;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.ensure_user_seed(new.id);
  perform public.ensure_stage2_seed(new.id);
  perform public.ensure_stage6_seed(new.id);
  return new;
end;
$$;

select public.ensure_stage6_seed(id) from auth.users;

create or replace function public.set_project_task_completed_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger project_tasks_completion
before insert or update of status on public.project_tasks
for each row execute function public.set_project_task_completed_at();

create or replace function public.set_project_milestone_completed_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger project_milestones_completion
before insert or update of status on public.project_milestones
for each row execute function public.set_project_milestone_completed_at();

create or replace function public.enforce_project_task_dependency()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  task_project uuid;
  dependency_project uuid;
  cycle_found boolean;
begin
  select project_id into task_project
  from public.project_tasks
  where user_id = new.user_id and id = new.task_id;

  select project_id into dependency_project
  from public.project_tasks
  where user_id = new.user_id and id = new.depends_on_task_id;

  if task_project is null or dependency_project is null or task_project <> dependency_project
     or new.project_id <> task_project then
    raise exception 'Task dependencies must reference tasks in the same project';
  end if;

  with recursive reachable(task_id, path) as (
    select new.depends_on_task_id, array[new.depends_on_task_id]
    union all
    select dependency.depends_on_task_id, reachable.path || dependency.depends_on_task_id
    from reachable
    join public.task_dependencies dependency
      on dependency.user_id = new.user_id
     and dependency.task_id = reachable.task_id
    where (tg_op = 'INSERT' or dependency.id <> old.id)
      and not dependency.depends_on_task_id = any(reachable.path)
  )
  select exists (select 1 from reachable where task_id = new.task_id)
  into cycle_found;

  if cycle_found then
    raise exception 'Task dependency would create a cycle';
  end if;
  return new;
end;
$$;

create trigger task_dependencies_validate
before insert or update on public.task_dependencies
for each row execute function public.enforce_project_task_dependency();

create or replace function public.rpc_save_project_task(
  p_task_id uuid,
  p_project_id uuid,
  p_title text,
  p_description text,
  p_status public.task_status,
  p_priority public.priority_level,
  p_assignee text,
  p_due_date date,
  p_estimated_hours numeric,
  p_dependency_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  saved_task_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication is required';
  end if;
  if nullif(trim(p_title), '') is null then
    raise exception 'Task title is required';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_dependency_ids, '{}'::uuid[])) as dependencies(dependency_id)
    where dependency_id is null
  ) or exists (
    select 1
    from unnest(coalesce(p_dependency_ids, '{}'::uuid[])) as dependencies(dependency_id)
    group by dependency_id
    having count(*) > 1
  ) then
    raise exception 'Task dependencies must be unique and non-empty';
  end if;

  if p_task_id is null then
    insert into public.project_tasks(
      user_id, project_id, title, description, status, priority, assignee, due_date, estimated_hours
    ) values (
      current_user_id, p_project_id, trim(p_title), nullif(trim(p_description), ''),
      p_status, p_priority, nullif(trim(p_assignee), ''), p_due_date, p_estimated_hours
    )
    returning id into saved_task_id;
  else
    update public.project_tasks
    set project_id = p_project_id,
        title = trim(p_title),
        description = nullif(trim(p_description), ''),
        status = p_status,
        priority = p_priority,
        assignee = nullif(trim(p_assignee), ''),
        due_date = p_due_date,
        estimated_hours = p_estimated_hours
    where user_id = current_user_id and id = p_task_id
    returning id into saved_task_id;
    if saved_task_id is null then
      raise exception 'Project task not found';
    end if;
  end if;

  delete from public.task_dependencies
  where user_id = current_user_id and task_id = saved_task_id;

  insert into public.task_dependencies(user_id, project_id, task_id, depends_on_task_id)
  select current_user_id, p_project_id, saved_task_id, dependency_id
  from unnest(coalesce(p_dependency_ids, '{}'::uuid[])) as dependencies(dependency_id);

  return saved_task_id;
end;
$$;
revoke all on function public.rpc_save_project_task(uuid, uuid, text, text, public.task_status, public.priority_level, text, date, numeric, uuid[]) from public, anon;
grant execute on function public.rpc_save_project_task(uuid, uuid, text, text, public.task_status, public.priority_level, text, date, numeric, uuid[]) to authenticated;

create or replace view public.v_learning_hours
with (security_invoker = true)
as
select session.user_id,
       session.id as session_id,
       session.learning_record_id,
       learning.topic,
       learning.skill_id,
       skill.name as skill_name,
       coalesce(session.project_id, learning.related_project_id) as project_id,
       project.name as project_name,
       session.goal_id,
       goal.title as goal_title,
       session.task_id,
       task.title as task_title,
       (session.started_at at time zone 'Africa/Nairobi')::date as session_date,
       session.duration_minutes,
       round(session.duration_minutes::numeric / 60, 2) as actual_hours,
       learning.planned_hours
from public.learning_sessions session
join public.learning_records learning
  on learning.user_id = session.user_id and learning.id = session.learning_record_id
left join public.skills skill
  on skill.user_id = learning.user_id and skill.id = learning.skill_id
left join public.projects project
  on project.user_id = session.user_id
 and project.id = coalesce(session.project_id, learning.related_project_id)
left join public.goals goal
  on goal.user_id = session.user_id and goal.id = session.goal_id
left join public.project_tasks task
  on task.user_id = session.user_id and task.id = session.task_id;

create or replace view public.v_project_progress
with (security_invoker = true)
as
with task_stats as (
  select task.user_id,
         task.project_id,
         count(*)::integer as total_tasks,
         count(*) filter (where task.status = 'completed')::integer as completed_tasks,
         count(*) filter (where task.status = 'in_progress')::integer as tasks_in_progress,
         coalesce(sum(task.estimated_hours), 0)::numeric(10, 2) as estimated_hours
  from public.project_tasks task
  group by task.user_id, task.project_id
),
task_actuals as (
  select session.user_id,
         coalesce(session.project_id, learning.related_project_id) as project_id,
         coalesce(sum(session.duration_minutes) filter (where session.task_id is not null), 0)::numeric / 60 as task_actual_hours
  from public.learning_sessions session
  join public.learning_records learning
    on learning.user_id = session.user_id and learning.id = session.learning_record_id
  group by session.user_id, coalesce(session.project_id, learning.related_project_id)
),
milestone_stats as (
  select milestone.user_id,
         milestone.project_id,
         count(*)::integer as total_milestones,
         count(*) filter (where milestone.status = 'completed')::integer as completed_milestones
  from public.project_milestones milestone
  group by milestone.user_id, milestone.project_id
)
select project.id as project_id,
       project.user_id,
       project.name,
       project.status,
       coalesce(task_stats.total_tasks, 0) as total_tasks,
       coalesce(task_stats.completed_tasks, 0) as completed_tasks,
       coalesce(task_stats.tasks_in_progress, 0) as tasks_in_progress,
       coalesce(milestone_stats.total_milestones, 0) as total_milestones,
       coalesce(milestone_stats.completed_milestones, 0) as completed_milestones,
       coalesce(task_stats.estimated_hours, 0)::numeric(10, 2) as estimated_hours,
       coalesce(task_actuals.task_actual_hours, 0)::numeric(10, 2) as actual_hours,
       case
         when coalesce(task_stats.total_tasks, 0) + coalesce(milestone_stats.total_milestones, 0) = 0 then 0::numeric
         else round(
           100.0 * (coalesce(task_stats.completed_tasks, 0) + coalesce(milestone_stats.completed_milestones, 0))
           / (task_stats.total_tasks + milestone_stats.total_milestones), 1
         )
       end as progress_pct
from public.projects project
left join task_stats
  on task_stats.user_id = project.user_id and task_stats.project_id = project.id
left join task_actuals
  on task_actuals.user_id = project.user_id and task_actuals.project_id = project.id
left join milestone_stats
  on milestone_stats.user_id = project.user_id and milestone_stats.project_id = project.id;

create or replace view public.v_goal_progress
with (security_invoker = true)
as
with local_clock as (
  select (now() at time zone 'Africa/Nairobi')::date as local_today
),
task_progress_rows as (
  select task.user_id, task.goal_id,
         count(*) filter (where task.status = 'completed')::numeric as completed_count,
         count(*)::numeric as total_count
  from public.goal_tasks task
  group by task.user_id, task.goal_id
  union all
  select link.user_id, link.goal_id,
         count(*) filter (where task.status = 'completed')::numeric as completed_count,
         count(*)::numeric as total_count
  from public.goal_projects link
  join public.project_tasks task
    on task.user_id = link.user_id and task.project_id = link.project_id
  group by link.user_id, link.goal_id
),
task_progress as (
  select user_id, goal_id, sum(completed_count) as completed_count, sum(total_count) as total_count
  from task_progress_rows
  group by user_id, goal_id
),
milestone_progress as (
  select milestone.user_id, milestone.goal_id,
         count(*) filter (where milestone.status = 'completed')::numeric as completed_count,
         count(*)::numeric as total_count
  from public.goal_milestones milestone
  group by milestone.user_id, milestone.goal_id
),
time_progress_rows as (
  select activity.user_id, activity.goal_id,
         coalesce(sum(coalesce(completion.duration_minutes, activity.duration_minutes, 0)), 0)::numeric as total_minutes
  from public.activities activity
  join public.activity_completions completion
    on completion.activity_id = activity.id and completion.user_id = activity.user_id
  where completion.status = 'completed' and activity.goal_id is not null
  group by activity.user_id, activity.goal_id
  union all
  select session.user_id, session.goal_id, sum(session.duration_minutes)::numeric as total_minutes
  from public.learning_sessions session
  where session.goal_id is not null
  group by session.user_id, session.goal_id
  union all
  select link.user_id, link.goal_id, sum(session.duration_minutes)::numeric as total_minutes
  from public.goal_projects link
  join public.learning_sessions session
    on session.user_id = link.user_id
   and session.project_id = link.project_id
   and session.goal_id is null
  group by link.user_id, link.goal_id
),
time_progress as (
  select user_id, goal_id, sum(total_minutes) as total_minutes
  from time_progress_rows
  group by user_id, goal_id
),
custom_progress as (
  select distinct on (log.user_id, log.goal_id)
         log.user_id, log.goal_id, log.measured_value
  from public.goal_progress_log log
  where log.source_type = 'custom_numeric'
  order by log.user_id, log.goal_id, log.created_at desc, log.id desc
),
contribution_progress as (
  select user_id, goal_id, sum(amount) as amount, currency
  from public.v_contribution_progress
  group by user_id, goal_id, currency
)
select goal.id as goal_id,
       goal.user_id,
       goal.title,
       goal.description,
       goal.parent_goal_id,
       goal.category_id,
       goal.priority,
       goal.start_date,
       goal.deadline,
       goal.measure,
       goal.target_value,
       goal.target_currency,
       goal.source_view,
       goal.manual_progress_pct,
       goal.status,
       goal.is_ambition,
       goal.ambition_label,
       case goal.measure
         when 'financial_amount' then case
           when contribution.goal_id is null or contribution.currency <> goal.target_currency then null
           else greatest(0, 100 * contribution.amount / nullif(goal.target_value, 0))
         end
         when 'completed_tasks' then coalesce(100 * task_progress.completed_count / nullif(task_progress.total_count, 0), 0)
         when 'milestone_completion' then coalesce(100 * milestone_progress.completed_count / nullif(milestone_progress.total_count, 0), 0)
         when 'time_spent' then coalesce(100 * time_progress.total_minutes / nullif(goal.target_value, 0), 0)
         when 'manual_percentage' then coalesce(goal.manual_progress_pct, 0)
         when 'custom_numeric' then coalesce(100 * custom_progress.measured_value / nullif(goal.target_value, 0), 0)
       end as progress_pct,
       (goal.measure = 'financial_amount' and contribution.goal_id is null) as waiting_for_data_source,
       (goal.status = 'active' and goal.deadline < local_clock.local_today
         and not (goal.measure = 'financial_amount' and contribution.goal_id is null)
         and case goal.measure
           when 'financial_amount' then contribution.goal_id is not null and contribution.amount >= goal.target_value
           when 'completed_tasks' then coalesce(task_progress.total_count, 0) > 0 and task_progress.completed_count = task_progress.total_count
           when 'milestone_completion' then coalesce(milestone_progress.total_count, 0) > 0 and milestone_progress.completed_count = milestone_progress.total_count
           when 'time_spent' then coalesce(time_progress.total_minutes, 0) >= coalesce(goal.target_value, 0)
           when 'manual_percentage' then coalesce(goal.manual_progress_pct, 0) >= 100
           when 'custom_numeric' then coalesce(custom_progress.measured_value, 0) >= coalesce(goal.target_value, 0)
         end is not true) as is_overdue,
       coalesce((goal.status = 'active' and goal.start_date is not null and goal.deadline > local_clock.local_today
         and (case goal.measure
           when 'financial_amount' then case when contribution.currency = goal.target_currency then 100 * contribution.amount / nullif(goal.target_value, 0) end
           when 'completed_tasks' then 100 * task_progress.completed_count / nullif(task_progress.total_count, 0)
           when 'milestone_completion' then 100 * milestone_progress.completed_count / nullif(milestone_progress.total_count, 0)
           when 'time_spent' then 100 * time_progress.total_minutes / nullif(goal.target_value, 0)
           when 'manual_percentage' then goal.manual_progress_pct
           when 'custom_numeric' then 100 * custom_progress.measured_value / nullif(goal.target_value, 0)
         end) < greatest(0, 100.0 * (local_clock.local_today - goal.start_date)::numeric / nullif(goal.deadline - goal.start_date, 0) * 0.75)), false) as is_at_risk,
       goal.created_at,
       goal.updated_at
from public.goals goal
cross join local_clock
left join task_progress on task_progress.user_id = goal.user_id and task_progress.goal_id = goal.id
left join milestone_progress on milestone_progress.user_id = goal.user_id and milestone_progress.goal_id = goal.id
left join time_progress on time_progress.user_id = goal.user_id and time_progress.goal_id = goal.id
left join custom_progress on custom_progress.user_id = goal.user_id and custom_progress.goal_id = goal.id
left join contribution_progress contribution
  on contribution.user_id = goal.user_id and contribution.goal_id = goal.id
 and contribution.currency = goal.target_currency;

create index projects_user_status_idx on public.projects(user_id, status);
create index project_milestones_project_due_idx on public.project_milestones(user_id, project_id, due_date);
create index project_tasks_project_status_idx on public.project_tasks(user_id, project_id, status, priority);
create index task_dependencies_task_idx on public.task_dependencies(user_id, task_id);
create index learning_records_user_topic_idx on public.learning_records(user_id, topic);
create index learning_sessions_user_started_idx on public.learning_sessions(user_id, started_at desc);
create index learning_sessions_project_idx on public.learning_sessions(user_id, project_id, started_at desc);
create index goal_projects_project_idx on public.goal_projects(user_id, project_id);
create index project_media_project_idx on public.project_media(user_id, project_id, created_at desc);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'projects','project_milestones','project_tasks','task_dependencies',
    'learning_records','learning_sessions','goal_projects','project_media'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('alter table public.%I force row level security', table_name);
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', table_name, table_name);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())', table_name, table_name);
    if table_name <> 'task_dependencies' then
      execute format('create trigger %I_set_updated before update on public.%I for each row execute function public.set_updated_at()', table_name, table_name);
    end if;
  end loop;
end;
$$;

grant select, insert, update, delete on public.projects, public.project_milestones, public.project_tasks,
  public.task_dependencies, public.learning_records, public.learning_sessions, public.goal_projects,
  public.project_media to authenticated;
grant select on public.v_learning_hours, public.v_project_progress to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-media', 'project-media', false, 20971520,
  array[
    'image/jpeg','image/png','image/webp','application/pdf','text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update set public = false, file_size_limit = 20971520,
  allowed_mime_types = excluded.allowed_mime_types;

create policy project_media_storage_read_own on storage.objects
for select using (bucket_id = 'project-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy project_media_storage_insert_own on storage.objects
for insert with check (bucket_id = 'project-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy project_media_storage_update_own on storage.objects
for update using (bucket_id = 'project-media' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'project-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy project_media_storage_delete_own on storage.objects
for delete using (bucket_id = 'project-media' and (storage.foldername(name))[1] = auth.uid()::text);
