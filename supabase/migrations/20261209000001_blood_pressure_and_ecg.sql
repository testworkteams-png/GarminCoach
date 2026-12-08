-- v171 — Tansiyon (blood_pressure_logs) ve EKG (ecg_records) tabloları
-- Health Connect BloodPressureRecord otomatik alımı, manuel ekleme ve Gemini EKG PDF/görsel ayrıştırma için.

create table if not exists public.blood_pressure_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_at timestamptz not null,
  systolic smallint not null check (systolic between 60 and 260),
  diastolic smallint not null check (diastolic between 30 and 180),
  pulse_bpm smallint check (pulse_bpm is null or pulse_bpm between 25 and 240),
  body_position text,
  measurement_location text,
  source text not null default 'manual',
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_bp_logs_user_measured
  on public.blood_pressure_logs (user_id, measured_at desc);

alter table public.blood_pressure_logs enable row level security;

drop policy if exists bp_logs_select_own on public.blood_pressure_logs;
create policy bp_logs_select_own on public.blood_pressure_logs
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists bp_logs_insert_own on public.blood_pressure_logs;
create policy bp_logs_insert_own on public.blood_pressure_logs
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists bp_logs_update_own on public.blood_pressure_logs;
create policy bp_logs_update_own on public.blood_pressure_logs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists bp_logs_delete_own on public.blood_pressure_logs;
create policy bp_logs_delete_own on public.blood_pressure_logs
  for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.blood_pressure_logs to service_role;
grant select, insert, update, delete on public.blood_pressure_logs to authenticated;

create table if not exists public.ecg_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recorded_at timestamptz not null,
  classification text not null default 'sinus_rhythm',
  avg_hr smallint check (avg_hr is null or avg_hr between 25 and 240),
  symptoms text,
  pr_ms smallint,
  qrs_ms smallint,
  qtc_ms smallint,
  source text not null default 'manual',
  ai_summary text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_ecg_records_user_recorded
  on public.ecg_records (user_id, recorded_at desc);

alter table public.ecg_records enable row level security;

drop policy if exists ecg_records_select_own on public.ecg_records;
create policy ecg_records_select_own on public.ecg_records
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists ecg_records_insert_own on public.ecg_records;
create policy ecg_records_insert_own on public.ecg_records
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists ecg_records_update_own on public.ecg_records;
create policy ecg_records_update_own on public.ecg_records
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ecg_records_delete_own on public.ecg_records;
create policy ecg_records_delete_own on public.ecg_records
  for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.ecg_records to service_role;
grant select, insert, update, delete on public.ecg_records to authenticated;
