-- v206 — YZ kullanım kayıtları katlama zamanlayıcısı (kullanıcı onayı 2026-12-09). Yalnız yeni iş eklenir;
-- mevcut cron.job kayıtlarına dokunulmaz. Her gece 00:30 UTC = 03:30 TSİ: 90 günden eski ai_usage_events satırları
-- ai_usage_daily özetine katlanıp silinir (public.ai_usage_rollup, tekrar çalıştırmak güvenli).
select cron.schedule('ai-usage-rollup', '30 0 * * *', $$select public.ai_usage_rollup(90);$$);
