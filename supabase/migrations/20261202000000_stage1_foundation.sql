create type currency_code as enum ('KES','USD','EUR','GBP');
create type goal_measure as enum ('financial_amount','completed_tasks','milestone_completion','time_spent','manual_percentage','custom_numeric');
create type goal_status as enum ('not_started','active','on_hold','completed','cancelled','archived');
create type priority_level as enum ('low','medium','high','critical');
create type task_status as enum ('backlog','todo','in_progress','testing','completed');
create type ledger_entry_type as enum (
  'income_earned','income_received','forex_realised_pl','forex_cost','forex_withdrawal','forex_withdrawal_receipt',
  'internal_transfer','investment_contribution','investment_purchase','investment_sale','dividend','interest',
  'capital_gain','capital_loss','fee','tax','adjustment','reversal'
);
create type trade_direction as enum ('buy','sell');
create type trade_outcome as enum ('win','loss','breakeven','open');
create type inv_tx_type as enum ('buy','sell','deposit','withdrawal','dividend','interest','distribution','fee','tax','other');
create type contribution_source as enum ('salary','forex_withdrawal','software_income','freelancing','business','other');
create type asset_class as enum ('nse_equity','intl_equity','etf','money_market','t_bill','t_bond','reit','gold','commodity','crypto','custom');
create type record_status as enum ('pending','confirmed','reversed','failed');

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

create table public.application_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  theme text not null default 'dark',
  base_currency currency_code not null default 'KES',
  timezone text not null default 'Africa/Nairobi',
  ai_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id)
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  full_legal_name text not null,
  preferred_name text,
  date_of_birth date,
  nationality text,
  location text,
  email text,
  phone text,
  biography text,
  mission_statement text,
  vision_statement text,
  interests text[],
  avatar_path text,
  social_profiles jsonb,
  professional_profiles jsonb,
  headline text,
  base_currency currency_code not null default 'KES',
  timezone text not null default 'Africa/Nairobi',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.education (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  institution text not null,
  qualification text,
  field text,
  start_date date,
  end_date date,
  graduation_date date,
  grade text,
  description text,
  status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint education_dates_valid check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.employment_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  employer text not null,
  job_title text,
  department text,
  employment_type text,
  location text,
  start_date date,
  end_date date,
  is_current boolean not null default false,
  responsibilities text[],
  achievements text[],
  skills_gained text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text,
  proficiency smallint constraint proficiency_range check (proficiency between 0 and 5),
  learning_status text not null default 'unset' check (learning_status in ('unset','planned','learning','practising','proficient')),
  evidence text,
  learning_objectives text,
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, id),
  unique(user_id, name)
);

create table public.skill_projects (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  project_id uuid not null,
  primary key (skill_id, project_id),
  foreign key (user_id, skill_id) references public.skills(user_id, id) on delete cascade
);

create table public.certifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, issuer text, issue_date date, expiry_date date, credential_id text, credential_url text, status text, document_id uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.book_records (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, author text, status text, pages_total integer, pages_read integer, started_on date, finished_on date, rating smallint, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.learning_resources (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null, title text not null, provider text, url text, status text, progress_pct numeric(5,2) check (progress_pct between 0 and 100),
  started_on date, completed_on date, hours_planned numeric(8,2), hours_actual numeric(8,2),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, category text, description text, storage_path text, mime_type text, size_bytes bigint, checksum text, uploaded_at timestamptz default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.tags (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, unique(user_id,name), unique(user_id,id), created_at timestamptz not null default now()
);

create table public.taggables (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  entity_table text not null, entity_id uuid not null,
  primary key(tag_id,entity_table,entity_id),
  foreign key (user_id,tag_id) references public.tags(user_id,id) on delete cascade
);

create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  base currency_code not null, quote currency_code not null, rate numeric(18,8) not null check(rate > 0),
  rate_date date not null, source text not null default 'manual',
  created_at timestamptz not null default now(),
  unique(user_id,base,quote,rate_date,source)
);

create or replace function public.fn_rate(p_base currency_code,p_quote currency_code,p_date date)
returns numeric language plpgsql stable security invoker as $$
declare found_rate numeric(18,8);
begin
  if p_base=p_quote then return 1; end if;
  select r.rate into found_rate from public.exchange_rates r
  where r.user_id=auth.uid() and r.base=p_base and r.quote=p_quote and r.rate_date<=p_date
  order by r.rate_date desc limit 1;
  if found_rate is null then
    raise exception 'No exchange rate found for %/% on or before %',p_base,p_quote,p_date using errcode='P0001';
  end if;
  return found_rate;
end
$$;

create table public.integration_status (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  integration text not null, status text not null default 'not_configured', heartbeat_at timestamptz,
  unique(user_id,integration), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.dashboard_layouts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  layout jsonb not null default '[]'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(user_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), user_id uuid default auth.uid() references auth.users(id) on delete set null,
  table_name text not null, record_id uuid, action text not null, old_data jsonb, new_data jsonb, created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, body text, channel text not null default 'in_app', read_at timestamptz, sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.notification_rules (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, enabled boolean not null default true, channel text not null default 'in_app', schedule jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.goal_categories (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, colour text, is_system boolean not null default false,
  unique(user_id,name), created_at timestamptz not null default now()
);

create table public.activity_categories (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, colour text, icon text, field_schema jsonb not null default '{}'::jsonb, is_system boolean not null default false,
  unique(user_id,name), created_at timestamptz not null default now()
);

create table public.income_category_lookup (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  is_system boolean not null default true,
  created_at timestamptz not null default now(),
  unique(user_id,name)
);

create or replace function public.ensure_user_seed(p_user_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare u uuid := p_user_id;
begin
  if u is null then return; end if;
  insert into public.application_settings(user_id) values(u) on conflict(user_id) do nothing;
  insert into public.profiles(user_id,full_legal_name,headline)
  values(u,'Daniel Ngugi Kiarie','IT professional · Aspiring software engineer · Forex trader · Long-term investor · Technology entrepreneur')
  on conflict(user_id) do nothing;
  if not exists (select 1 from public.education where user_id=u) then
    insert into public.education(user_id,institution,qualification,start_date,end_date,graduation_date) values
      (u,'Kirinyaga University','Bachelor of Business Information Technology','2021-09-01','2025-05-31','2025-10-01'),
      (u,'Nyaga Secondary School',null,'2016-02-01','2021-03-31',null);
  end if;
  if not exists (select 1 from public.employment_history where user_id=u) then
    insert into public.employment_history(user_id,employer,job_title,department)
    values(u,'NAWASCO','Attachment Trainee','IT Department');
  end if;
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
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  perform public.ensure_user_seed(new.id);
  return new;
end;
$$;
revoke all on function public.ensure_user_seed(uuid) from public, anon, authenticated;

create or replace function public.ensure_user_seed()
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to initialize account data';
  end if;
  perform public.ensure_user_seed(auth.uid());
end;
$$;
revoke all on function public.ensure_user_seed() from public, anon;
grant execute on function public.ensure_user_seed() to authenticated;

-- Authentication seeding is invoked by the client after signup/login as well as by this trigger.
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_auth_user();

create or replace function public.audit_profile_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.audit_logs(user_id,table_name,record_id,action,old_data,new_data)
  values(coalesce(auth.uid(),new.user_id,old.user_id),TG_TABLE_NAME,coalesce(new.id,old.id),TG_OP,to_jsonb(old),to_jsonb(new));
  return coalesce(new,old);
end;
$$;

create trigger profiles_audit after insert or update or delete on public.profiles
for each row execute function public.audit_profile_change();
create trigger application_settings_audit after insert or update or delete on public.application_settings
for each row execute function public.audit_profile_change();
create trigger education_audit after insert or update or delete on public.education
for each row execute function public.audit_profile_change();
create trigger employment_history_audit after insert or update or delete on public.employment_history
for each row execute function public.audit_profile_change();

alter table public.application_settings enable row level security; alter table public.application_settings force row level security;
alter table public.audit_logs enable row level security; alter table public.audit_logs force row level security;
create policy audit_logs_select on public.audit_logs for select using (user_id = auth.uid());
alter table public.profiles enable row level security; alter table public.profiles force row level security;
alter table public.education enable row level security; alter table public.education force row level security;
alter table public.employment_history enable row level security; alter table public.employment_history force row level security;
alter table public.skills enable row level security; alter table public.skills force row level security;
alter table public.skill_projects enable row level security; alter table public.skill_projects force row level security;
alter table public.certifications enable row level security; alter table public.certifications force row level security;
alter table public.book_records enable row level security; alter table public.book_records force row level security;
alter table public.learning_resources enable row level security; alter table public.learning_resources force row level security;
alter table public.documents enable row level security; alter table public.documents force row level security;
alter table public.tags enable row level security; alter table public.tags force row level security;
alter table public.taggables enable row level security; alter table public.taggables force row level security;
alter table public.exchange_rates enable row level security; alter table public.exchange_rates force row level security;
alter table public.integration_status enable row level security; alter table public.integration_status force row level security;
alter table public.dashboard_layouts enable row level security; alter table public.dashboard_layouts force row level security;
alter table public.notifications enable row level security; alter table public.notifications force row level security;
alter table public.notification_rules enable row level security; alter table public.notification_rules force row level security;
alter table public.goal_categories enable row level security; alter table public.goal_categories force row level security;
alter table public.activity_categories enable row level security; alter table public.activity_categories force row level security;
alter table public.income_category_lookup enable row level security; alter table public.income_category_lookup force row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'application_settings','profiles','education','employment_history','skills','skill_projects','certifications','book_records',
    'learning_resources','documents','tags','taggables','exchange_rates','integration_status','dashboard_layouts','notifications',
    'notification_rules','goal_categories','activity_categories','income_category_lookup'
  ] loop
    execute format('create policy %I_select on public.%I for select using (user_id = auth.uid())',t,t);
    execute format('create policy %I_insert on public.%I for insert with check (user_id = auth.uid())',t,t);
    execute format('create policy %I_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())',t,t);
    execute format('create policy %I_delete on public.%I for delete using (user_id = auth.uid())',t,t);
  end loop;
end;
$$;

create index education_user_idx on public.education(user_id);
create index employment_user_idx on public.employment_history(user_id);
create index skills_user_idx on public.skills(user_id);
create unique index skills_user_lower_name_idx on public.skills(user_id,lower(name));
create index exchange_user_date_idx on public.exchange_rates(user_id,rate_date);
create index notification_user_idx on public.notifications(user_id,created_at desc);
create index skill_projects_user_idx on public.skill_projects(user_id);
create index certifications_user_idx on public.certifications(user_id);
create index book_records_user_idx on public.book_records(user_id);
create index learning_resources_user_idx on public.learning_resources(user_id);
create index documents_user_idx on public.documents(user_id);
create index taggables_user_idx on public.taggables(user_id);
create index audit_logs_user_created_idx on public.audit_logs(user_id,created_at desc);
create index notification_rules_user_idx on public.notification_rules(user_id);
create index activity_categories_user_idx on public.activity_categories(user_id);
create index income_category_lookup_user_idx on public.income_category_lookup(user_id);
create unique index goal_categories_lower_name_idx on public.goal_categories(user_id,lower(name));
create unique index activity_categories_lower_name_idx on public.activity_categories(user_id,lower(name));
create unique index income_category_lookup_lower_name_idx on public.income_category_lookup(user_id,lower(name));

do $$
declare t text;
begin
  foreach t in array array[
    'application_settings','profiles','education','employment_history','skills','certifications','book_records',
    'learning_resources','documents','exchange_rates','integration_status','dashboard_layouts',
    'notification_rules','goal_categories','activity_categories','income_category_lookup'
  ] loop
    execute format('create trigger %I_set_updated before update on public.%I for each row execute function public.set_updated_at()', t||'_updated', t);
  end loop;
end;
$$;
