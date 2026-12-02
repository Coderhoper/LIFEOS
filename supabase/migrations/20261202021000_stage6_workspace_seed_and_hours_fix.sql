alter table public.projects
  add column seed_key text,
  add constraint projects_user_seed_key unique (user_id, seed_key);

update public.projects
set seed_key = case name
  when 'LIFEOS' then 'lifeos'
  when 'Business Management System' then 'business-management-system'
  when 'Internal Company Communication and Issue Management System' then 'internal-company-communication'
  when 'Billionaire Trader Academy' then 'billionaire-trader-academy'
end
where seed_key is null
  and name in (
    'LIFEOS',
    'Business Management System',
    'Internal Company Communication and Issue Management System',
    'Billionaire Trader Academy'
  );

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

  insert into public.projects(user_id, seed_key, name)
  values
    (p_user_id, 'lifeos', 'LIFEOS'),
    (p_user_id, 'business-management-system', 'Business Management System'),
    (p_user_id, 'internal-company-communication', 'Internal Company Communication and Issue Management System'),
    (p_user_id, 'billionaire-trader-academy', 'Billionaire Trader Academy')
  on conflict (user_id, seed_key) do nothing;
end;
$$;
revoke all on function public.ensure_stage6_seed(uuid) from public, anon, authenticated;

select public.ensure_stage6_seed(id) from auth.users;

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
         coalesce(sum(session.duration_minutes), 0)::numeric / 60 as task_actual_hours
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
    on session.user_id = link.user_id and session.goal_id is null
  join public.learning_records learning
    on learning.user_id = session.user_id and learning.id = session.learning_record_id
   and coalesce(session.project_id, learning.related_project_id) = link.project_id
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

select public.ensure_stage6_seed(id) from auth.users;
