-- v208 — Çoklu saat (Faz A): her saat kaynağının günlük ham değerleri. Health Connect eşitlemesinde APK v1.0.44+
-- `days[].by_source.<paket>` gönderir; garmin-coach-engine v96 burada saklar ve `daily_biometrics`'e akıllı ortalamayla
-- birleştirir (hangi alanın hangi kaynaktan geldiği `daily_biometrics.raw_payload.telemetry_extra.field_sources`).
-- source: Health Connect paket adı (ör. com.fitbit.FitbitMobile, com.sec.android.app.shealth) — ileride "garmin".
create table if not exists public.device_daily_metrics (
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  source text not null check (char_length(source) between 1 and 200),
  metrics jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, log_date, source)
);

alter table public.device_daily_metrics enable row level security;

drop policy if exists device_daily_metrics_select_own on public.device_daily_metrics;
create policy device_daily_metrics_select_own on public.device_daily_metrics
  for select to authenticated using (user_id = auth.uid());

grant select on public.device_daily_metrics to authenticated;
grant select, insert, update, delete on public.device_daily_metrics to service_role;
