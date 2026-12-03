alter table public.documents
  add column if not exists archived_at timestamptz;

create unique index if not exists documents_user_id_id_key
  on public.documents(user_id, id);

alter table public.documents
  add constraint documents_category_allowed check (
    category is null or category in (
      'personal_id', 'academic_certificates', 'cv_professional',
      'employment_contracts', 'financial_statements', 'investment_statements',
      'forex_reports', 'project_documentation', 'certificates', 'other'
    )
  ) not valid,
  add constraint documents_mime_allowed check (
    mime_type is null or mime_type in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'text/plain', 'text/csv'
    )
  ) not valid,
  add constraint documents_size_allowed check (
    size_bytes is null or (size_bytes > 0 and size_bytes <= 20971520)
  ) not valid,
  add constraint documents_checksum_sha256 check (
    checksum is null or checksum ~ '^[a-f0-9]{64}$'
  ) not valid,
  add constraint documents_storage_path_owner check (
    storage_path is null or storage_path like user_id::text || '/%'
  ) not valid;

create table public.document_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null,
  entity_table text not null check (entity_table in (
    'profiles', 'education', 'employment_history', 'goals', 'projects',
    'income_transactions', 'investment_transactions', 'forex_trades', 'assets', 'liabilities'
  )),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (user_id, document_id)
    references public.documents(user_id, id) on delete cascade,
  unique (user_id, document_id, entity_table, entity_id)
);

create index document_links_entity_idx
  on public.document_links(user_id, entity_table, entity_id);
create index document_links_document_idx
  on public.document_links(user_id, document_id);

create table public.document_tags (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (document_id, tag_id),
  foreign key (user_id, document_id)
    references public.documents(user_id, id) on delete cascade,
  foreign key (user_id, tag_id)
    references public.tags(user_id, id) on delete cascade
);

create index document_tags_tag_idx on public.document_tags(user_id, tag_id);

create table public.data_export_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null default 'processing'
    check (status in ('processing', 'completed', 'failed')),
  document_count integer not null default 0 check (document_count >= 0),
  archive_path text,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz
);

alter table public.document_links enable row level security;
alter table public.document_links force row level security;
create policy document_links_select_own on public.document_links
  for select to authenticated using (user_id = auth.uid());
create policy document_links_insert_own on public.document_links
  for insert to authenticated with check (user_id = auth.uid());
create policy document_links_delete_own on public.document_links
  for delete to authenticated using (user_id = auth.uid());

alter table public.document_tags enable row level security;
alter table public.document_tags force row level security;
create policy document_tags_select_own on public.document_tags
  for select to authenticated using (user_id = auth.uid());
create policy document_tags_insert_own on public.document_tags
  for insert to authenticated with check (user_id = auth.uid());
create policy document_tags_delete_own on public.document_tags
  for delete to authenticated using (user_id = auth.uid());

alter table public.data_export_jobs enable row level security;
alter table public.data_export_jobs force row level security;
create policy data_export_jobs_select_own on public.data_export_jobs
  for select to authenticated using (user_id = auth.uid());
create policy data_export_jobs_insert_own on public.data_export_jobs
  for insert to authenticated with check (user_id = auth.uid());
create policy data_export_jobs_update_own on public.data_export_jobs
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete
  on public.document_links, public.document_tags, public.data_export_jobs
  to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 20971520,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'text/plain', 'text/csv'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('data-exports', 'data-exports', false, 524288000, array['application/zip'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy documents_storage_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy documents_storage_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy documents_storage_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy documents_storage_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.fn_document_entity_owned(
  p_entity_table text,
  p_entity_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  found_owned boolean;
begin
  if p_entity_table not in (
    'profiles', 'education', 'employment_history', 'goals', 'projects',
    'income_transactions', 'investment_transactions', 'forex_trades', 'assets', 'liabilities'
  ) then
    return false;
  end if;

  execute format(
    'select exists (select 1 from public.%I where id = $1 and user_id = $2)',
    p_entity_table
  ) into found_owned using p_entity_id, p_user_id;

  return found_owned;
end;
$$;

revoke all on function public.fn_document_entity_owned(text, uuid, uuid) from public;

create or replace function public.fn_validate_document_link()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  document_owner uuid;
begin
  select d.user_id into document_owner
  from public.documents d
  where d.id = new.document_id;

  if document_owner is distinct from new.user_id
    or not public.fn_document_entity_owned(new.entity_table, new.entity_id, new.user_id) then
    raise exception 'Document and linked record must belong to the same user'
      using errcode = '23503';
  end if;

  return new;
end;
$$;

create trigger document_links_validate_owner
before insert or update on public.document_links
for each row execute function public.fn_validate_document_link();
revoke all on function public.fn_validate_document_link() from public;

create or replace function public.fn_cleanup_document_links()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.document_links
  where user_id = old.user_id
    and entity_table = tg_table_name
    and entity_id = old.id;
  return old;
end;
$$;

revoke all on function public.fn_cleanup_document_links() from public;

do $migration$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'education', 'employment_history', 'goals', 'projects',
    'income_transactions', 'investment_transactions', 'forex_trades', 'assets', 'liabilities'
  ] loop
    execute format(
      'create trigger cleanup_document_links_after_delete after delete on public.%I for each row execute function public.fn_cleanup_document_links()',
      table_name
    );
  end loop;
end;
$migration$;

create or replace function public.fn_validate_document_metadata()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  validate_metadata boolean;
begin
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'Document owner must match the authenticated user'
      using errcode = '42501';
  end if;

  validate_metadata := tg_op = 'INSERT';
  if tg_op = 'UPDATE' then
    validate_metadata := row(new.category, new.storage_path, new.mime_type, new.size_bytes, new.checksum)
      is distinct from row(old.category, old.storage_path, old.mime_type, old.size_bytes, old.checksum);
  end if;

  if validate_metadata then
    if new.category is null or new.storage_path is null or new.mime_type is null
      or new.size_bytes is null or new.checksum is null then
      raise exception 'Document category, storage path, MIME type, size, and checksum are required'
        using errcode = '23514';
    end if;

    if split_part(new.storage_path, '/', 1) <> new.user_id::text
      or split_part(new.storage_path, '/', 2) <> new.id::text
      or split_part(new.storage_path, '/', 3) = '' then
      raise exception 'Document storage path must be in the owner folder'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger documents_validate_metadata
before insert or update on public.documents
for each row execute function public.fn_validate_document_metadata();
revoke all on function public.fn_validate_document_metadata() from public;

create or replace function public.fn_document_has_posted_financial_links(p_document_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  return exists (
    select 1
    from public.document_links l
    join public.income_transactions t on l.entity_table = 'income_transactions' and t.id = l.entity_id
    where l.document_id = p_document_id and l.user_id = owner_id and t.stage in ('earned', 'received')
  ) or exists (
    select 1
    from public.document_links l
    join public.investment_transactions t on l.entity_table = 'investment_transactions' and t.id = l.entity_id
    where l.document_id = p_document_id and l.user_id = owner_id and t.status = 'confirmed'
  ) or exists (
    select 1
    from public.document_links l
    join public.forex_trades t on l.entity_table = 'forex_trades' and t.id = l.entity_id
    where l.document_id = p_document_id and l.user_id = owner_id and t.status = 'closed'
  );
end;
$$;

revoke all on function public.fn_document_has_posted_financial_links(uuid) from public;
grant execute on function public.fn_document_has_posted_financial_links(uuid) to authenticated;

create or replace function public.fn_guard_document_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (
    exists (
      select 1 from public.document_links l
      join public.income_transactions t on l.entity_table = 'income_transactions' and t.id = l.entity_id
      where l.document_id = old.id and t.stage in ('earned', 'received')
    ) or exists (
      select 1 from public.document_links l
      join public.investment_transactions t on l.entity_table = 'investment_transactions' and t.id = l.entity_id
      where l.document_id = old.id and t.status = 'confirmed'
    ) or exists (
      select 1 from public.document_links l
      join public.forex_trades t on l.entity_table = 'forex_trades' and t.id = l.entity_id
      where l.document_id = old.id and t.status = 'closed'
    )
  ) then
    raise exception 'Documents linked to posted financial records must be archived, not deleted'
      using errcode = '23514';
  end if;

  return old;
end;
$$;

create trigger documents_guard_posted_delete
before delete on public.documents
for each row execute function public.fn_guard_document_delete();
revoke all on function public.fn_guard_document_delete() from public;

create or replace function public.rpc_export_user_data()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_id uuid := auth.uid();
  table_row record;
  result jsonb := '{}'::jsonb;
  table_data jsonb;
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  for table_row in
    select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
      and not a.attisdropped
    where n.nspname = 'public'
      and c.relkind = 'r'
    order by c.relname
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(row_data)), ''[]''::jsonb) from public.%I row_data where user_id = $1',
      table_row.table_name
    ) into table_data using owner_id;
    result := result || jsonb_build_object(table_row.table_name, table_data);
  end loop;

  return result;
end;
$$;

revoke all on function public.rpc_export_user_data() from public;
grant execute on function public.rpc_export_user_data() to authenticated;
