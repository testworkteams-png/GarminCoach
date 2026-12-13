-- Cihaz eşitlemesi ve Mücadele yalnız daily_biometrics kullanır.
create table public.manual_biometrics (
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  body_battery_max integer check (body_battery_max between 0 and 100),
  sleep_score integer check (sleep_score between 0 and 100),
  hrv_nightly_avg integer check (hrv_nightly_avg between 1 and 300),
  rhr integer check (rhr between 20 and 220),
  steps integer check (steps between 0 and 200000),
  revision integer not null default 1,
  primary key (user_id, log_date)
);
alter table public.manual_biometrics enable row level security;
revoke all on public.manual_biometrics from public, anon, authenticated;
grant select on public.manual_biometrics to authenticated;
grant select, insert, update on public.manual_biometrics to service_role;
create policy manual_biometrics_read_own on public.manual_biometrics
  for select to authenticated using ((select auth.uid()) = user_id);
