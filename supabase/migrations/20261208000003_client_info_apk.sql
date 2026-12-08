-- v143: Telefonun (Android APK) sürüm/cihaz bilgisi, tarayıcı açılışlarından ayrı saklanır.
-- client_info yalnızca son açılan cihazı tutuyordu; Mac'ten panele bakmak telefonu "unutturup"
-- yeni APK duyurusundan düşürüyordu.
alter table public.athlete_settings
  add column if not exists client_info_apk jsonb;

update public.athlete_settings
   set client_info_apk = client_info
 where client_info_apk is null
   and client_info->>'platform' = 'android_apk';
