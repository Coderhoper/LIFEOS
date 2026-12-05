-- ATLAS multi-tenant onboarding: stop copying founder-specific data into other accounts.
create or replace function public.ensure_user_seed(p_user_id uuid)
returns void language plpgsql security definer set search_path=public,auth as $$
declare u uuid := p_user_id;
begin
 if u is null then return; end if;
 insert into public.application_settings(user_id) values(u) on conflict(user_id) do nothing;
 insert into public.profiles(user_id,full_legal_name,preferred_name,email,phone,location,nationality,headline)
 select u,coalesce(nullif(btrim(raw_user_meta_data->>'full_legal_name'),''),nullif(split_part(coalesce(email,''),'@',1),''),'ATLAS Member'),
  nullif(btrim(raw_user_meta_data->>'preferred_name'),''),email,nullif(btrim(raw_user_meta_data->>'phone'),''),
  nullif(btrim(raw_user_meta_data->>'location'),''),nullif(btrim(raw_user_meta_data->>'nationality'),''),
  nullif(btrim(raw_user_meta_data->>'headline'),'')
 from auth.users where id=u on conflict(user_id) do nothing;
 insert into public.goal_categories(user_id,name,colour,is_system) values
  (u,'Personal development','#C9A24B',true),(u,'Career','#4F86F7',true),(u,'Financial','#22C55E',true),
  (u,'Health','#EC4899',true),(u,'Learning','#8B5CF6',true),(u,'Relationship','#F97316',true),
  (u,'Investment','#EAB308',true),(u,'Business','#06B6D4',true),(u,'Lifestyle','#64748B',true)
 on conflict(user_id,name) do nothing;
 insert into public.activity_categories(user_id,name,colour,is_system) values
  (u,'Deep work','#C9A24B',true),(u,'Learning','#8B5CF6',true),(u,'Health','#22C55E',true),
  (u,'Trading','#EAB308',true),(u,'Personal','#64748B',true),(u,'Business','#06B6D4',true),
  (u,'Social','#F97316',true),(u,'Finance','#4F86F7',true),(u,'Career','#EC4899',true),(u,'Rest','#94A3B8',true)
 on conflict(user_id,name) do nothing;
 insert into public.integration_status(user_id,integration,status) values
  (u,'scheduler','not_configured'),(u,'email','not_configured'),(u,'fx_api','not_configured'),(u,'market_data','not_configured'),
  (u,'broker_api','not_configured'),(u,'calendar','not_configured'),(u,'ai','not_configured')
 on conflict(user_id,integration) do nothing;
end; $$;

create or replace function public.ensure_stage2_seed(p_user_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_user_id is null then return; end if;
 insert into public.notification_rules(user_id,name,event_type,minutes_before,enabled,channel) values
  (p_user_id,'Goal deadlines','goal_deadline',1440,true,'in_app'),
  (p_user_id,'Goal milestones','goal_milestone',1440,true,'in_app'),
  (p_user_id,'Activities','activity',10,true,'in_app'),
  (p_user_id,'Habits','habit',0,true,'in_app'),
  (p_user_id,'Personal events','personal_event',10,true,'in_app')
 on conflict do nothing;
end; $$;

create or replace function public.ensure_stage6_seed(p_user_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_user_id is null then return; end if;
 -- Personal projects are never copied into another account.
end; $$;

-- Remove only exact automatic seed rows from accounts that are not the founder's verified profile.
with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.education e using non_owner n where e.user_id=n.id
 and ((e.institution='Kirinyaga University' and e.qualification='Bachelor of Business Information Technology' and e.start_date=date '2021-09-01' and e.end_date=date '2025-05-31')
   or (e.institution='Nyaga Secondary School' and e.start_date=date '2016-02-01' and e.end_date=date '2021-03-31'));
with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.employment_history h using non_owner n where h.user_id=n.id and h.employer='NAWASCO' and h.job_title='Attachment Trainee' and h.department='IT Department';
with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.goals g using non_owner n where g.user_id=n.id and g.title in
 ('Invest USD 10,000 in personal contributions','Forex monthly profit ambition USD 500');
with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
delete from public.projects p using non_owner n where p.user_id=n.id and p.name in
 ('LIFEOS','Business Management System','Internal Company Communication and Issue Management System','Billionaire Trader Academy');
with non_owner as (select u.id from auth.users u where not exists
 (select 1 from public.profiles p where p.user_id=u.id and p.email=u.email and p.full_legal_name='Daniel Ngugi Kiarie'))
update public.profiles p set headline=null,updated_at=now() from non_owner n
where p.user_id=n.id and p.headline='IT professional · Aspiring software engineer · Forex trader · Long-term investor · Technology entrepreneur';
