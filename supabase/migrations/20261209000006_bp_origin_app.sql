-- v181 — Tansiyon kaydının Health Connect'teki gerçek kaynak uygulaması (ör. OMRON connect) ve
-- ekran görüntüsünden YZ ile alınan ölçümler (source = 'screenshot_ai').
alter table public.blood_pressure_logs
  add column if not exists origin_app text;
