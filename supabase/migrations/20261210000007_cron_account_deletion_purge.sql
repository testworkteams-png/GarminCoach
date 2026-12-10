-- web v240 / engine v103 — Günlük kalıcı hesap silme (kullanıcı onayıyla eklendi: "7 gün bekleme" seçeneği).
-- 01:30 UTC (04:30 İstanbul). Gizli anahtar çalışma anında Vault `cron_secret`'tan okunur.
-- Canlıya 2026-12-10'da jobid 11 olarak uygulandı. Geri alma: select cron.unschedule('account_deletion_purge');
select cron.schedule(
  'account_deletion_purge',
  '30 1 * * *',
  $cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)
    ),
    body := '{"action":"purgeDeletedAccounts"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cmd$
);
