alter table public.import_batches
  drop constraint import_batches_status_check;

alter table public.import_batches
  add constraint import_batches_status_check
  check (status in ('processing', 'completed', 'completed_with_errors'));

alter table public.import_rows
  drop constraint import_rows_status_check;

alter table public.import_rows
  add constraint import_rows_status_check
  check (status in ('pending', 'imported', 'duplicate', 'rejected'));
