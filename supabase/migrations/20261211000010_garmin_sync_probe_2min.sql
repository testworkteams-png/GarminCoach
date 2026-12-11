-- Uyarlanabilir Garmin yoklaması: 5 dk → 2 dk. Gece (00:00–07:30 İstanbul) ritmi
-- garmin-coach-engine içinde 6 dk'ya düşürülür (dakika % 6 kontrolü).
-- Geri alma: select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'garmin_sync_probe'), schedule := '*/5 * * * *');
select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'garmin_sync_probe'),
  schedule := '*/2 * * * *'
);
