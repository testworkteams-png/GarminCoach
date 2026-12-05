ALTER TABLE public.athlete_settings
  ADD COLUMN IF NOT EXISTS last_morning_notif_date date;

UPDATE public.athlete_settings
SET last_morning_notif_date = last_daily_report_date
WHERE last_daily_report_date IS NOT NULL
  AND last_morning_notif_date IS NULL;
