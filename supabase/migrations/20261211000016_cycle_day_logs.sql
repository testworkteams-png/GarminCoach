-- v298 — Döngü günlük kaydı (akış, ruh hali, enerji, belirti, cinsel aktivite).
-- Dönem başlangıç/bitişi `menstrual_cycles`'ta kalır (motor, ana ekran ve faz hesabı onu okur); bu tablo yalnız eklentidir.
-- İstemci (menstrual-cycle.js) bir günün satırını kısmi alanlarla upsert eder; boş bırakılan alan null kalır.
create table if not exists public.cycle_day_logs (
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  flow text check (flow in ('none', 'spotting', 'light', 'medium', 'heavy')),
  mood text check (mood in ('low', 'calm', 'sensitive', 'good')),
  energy text check (energy in ('low', 'mid', 'high')),
  symptoms text[] not null default '{}'::text[],
  sex text check (sex in ('none', 'protected', 'unprotected')),
  updated_at timestamptz not null default now(),
  primary key (user_id, log_date)
);

alter table public.cycle_day_logs enable row level security;

drop policy if exists cycle_day_logs_select_own on public.cycle_day_logs;
create policy cycle_day_logs_select_own on public.cycle_day_logs
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists cycle_day_logs_insert_own on public.cycle_day_logs;
create policy cycle_day_logs_insert_own on public.cycle_day_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists cycle_day_logs_update_own on public.cycle_day_logs;
create policy cycle_day_logs_update_own on public.cycle_day_logs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists cycle_day_logs_delete_own on public.cycle_day_logs;
create policy cycle_day_logs_delete_own on public.cycle_day_logs
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.cycle_day_logs to authenticated;
grant select, insert, update, delete on public.cycle_day_logs to service_role;
