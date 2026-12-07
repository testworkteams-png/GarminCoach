-- v120: pg_cron HTTP çağrılarına 60 sn pg_net zaman aşımı
-- Sorun: net.http_post varsayılan 5000 ms bekliyordu. garmin_silent_sync (dokumaniSessizGuncelle)
-- 8–31 sn sürdüğü için pg_net yanıtı beklemeyi bırakıp "timeout" yazıyordu (iş yine de tamamlanıyordu),
-- Yönetim Paneli'nde ~%11 sahte "zaman aşımı/hata" uyarısı oluşuyordu.
-- Çözüm: Yalnızca mevcut komutun body parametresinden sonra `timeout_milliseconds := 60000` eklenir.
-- Zamanlama, x-cron-secret (Vault) başlığı, gövde ve görev kimlikleri değişmez; görev silinmez/durdurulmaz.
-- İdempotent: komutta zaten timeout_milliseconds varsa dokunulmaz.

DO $$
DECLARE
  r record;
  v_new text;
BEGIN
  FOR r IN
    SELECT jobid, command
    FROM cron.job
    WHERE jobid IN (1, 2, 4, 5, 6, 7)
      AND command ILIKE '%net.http_post%'
      AND command NOT ILIKE '%timeout_milliseconds%'
  LOOP
    v_new := regexp_replace(
      r.command,
      '(body\s*:=\s*''[^'']*''::jsonb)\s*\)',
      E'\\1,\n    timeout_milliseconds := 60000\n  )'
    );
    IF v_new IS DISTINCT FROM r.command THEN
      PERFORM cron.alter_job(job_id := r.jobid, command := v_new);
    END IF;
  END LOOP;
END $$;
