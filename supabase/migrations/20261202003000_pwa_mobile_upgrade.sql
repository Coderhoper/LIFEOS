alter table public.application_settings
  add column session_timeout_minutes integer not null default 30,
  add constraint application_settings_session_timeout_valid
    check (session_timeout_minutes between 0 and 1440);
