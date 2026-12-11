-- Ortak YZ havuzu sağlayıcı öz-testi — haftalık (kullanıcı isteğiyle eklendi, 2026-12-11).
-- Pazartesi 06:00 UTC (09:00 İstanbul): ai-insights-engine `poolSelfTest` her Gemini / Groq / Cloudflare modelini küçük
-- bir JSON isteğiyle dener; sonuçlar ai_usage_events'e `pool_selftest` özelliğiyle yazılır (yönetim paneli → Yapay Zekâ).
-- Gizli anahtar çalışma anında Vault `cron_secret`'tan okunur. Geri alma: select cron.unschedule('ai_pool_selftest_weekly');
select cron.schedule(
  'ai_pool_selftest_weekly',
  '0 6 * * 1',
  $cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/ai-insights-engine',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)
    ),
    body := '{"action":"poolSelfTest"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cmd$
);
