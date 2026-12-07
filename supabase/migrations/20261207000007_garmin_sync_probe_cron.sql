-- Garmin "değişince senkronla": 5 dakikalık garminSyncProbe cron görevi (garmin-coach-engine v44+)
-- - Yeni görev: garmin_sync_probe (*/5) → garminSyncProbe; x-cron-secret Vault'tan çalışma anında okunur, pg_net 60 sn zaman aşımı.
-- - jobid 2 (garmin_silent_sync) ve 6 (garmin_workout_check) SİLİNMEZ, yalnızca pasife alınır (geri almak için active := true).
-- - Diğer görevler (1, 4, 5, 7, 8) değişmez. İdempotent.

DO $$
DECLARE
  v_existing_id bigint;
BEGIN
  SELECT jobid INTO v_existing_id FROM cron.job WHERE jobname = 'garmin_sync_probe' LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing_id);
  END IF;

  PERFORM cron.schedule(
    'garmin_sync_probe',
    '*/5 * * * *',
    $cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)
    ),
    body := '{"action":"garminSyncProbe"}'::jsonb,
    timeout_milliseconds := 60000
  );
$cmd$
  );

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 2 AND jobname = 'garmin_silent_sync') THEN
    PERFORM cron.alter_job(job_id := 2, active := false);
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 6 AND jobname = 'garmin_workout_check') THEN
    PERFORM cron.alter_job(job_id := 6, active := false);
  END IF;
END $$;

-- Geri alma (gerekirse):
--   select cron.alter_job(job_id := 2, active := true);
--   select cron.alter_job(job_id := 6, active := true);
--   select cron.unschedule('garmin_sync_probe');
