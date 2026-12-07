-- İstemci sürüm & cihaz bilgisi (garmin-coach-engine reportClientInfo, ön yüz v126+)
-- Yönetim paneli kullanıcı satırında web/APK sürüm rozeti ve telefon modeli için.
-- Biçim: {"web":"v126","apk_name":"1.0.25","apk_code":125,"platform":"android_apk|pwa|browser",
--         "device":{"brand":"Samsung","model":"SM-S918B","os":"Android 14"},"at":"<ISO>"}
-- Yalnızca Edge Function (service role) yazar; update_settings izin listesinde yoktur. İdempotent.

alter table public.athlete_settings
  add column if not exists client_info jsonb;

comment on column public.athlete_settings.client_info is
  'Son bildirilen istemci sürümü/platformu/cihazı (reportClientInfo). Yönetim paneli sürüm rozeti için.';
