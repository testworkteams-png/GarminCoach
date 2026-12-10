-- web v242 / engine v104 — Mücadele bildirimleri için saatlik tetik (kullanıcı onayıyla eklendi).
-- Her saatin 20. dakikası (UTC); motor İstanbul saatine göre karar verir: Pazartesi 09:xx haftalık sonuç, 09–22 arası geçilme uyarısı.
-- Gizli anahtar çalışma anında Vault `cron_secret`'tan okunur. Geri alma: select cron.unschedule('challenge_tick');
select cron.schedule(
  'challenge_tick',
  '20 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)
    ),
    body := '{"action":"challengeTick"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cmd$
);
