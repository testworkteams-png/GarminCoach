-- v236 — Bildirim türü tercihleri (Ayarlar › Bildirimler). Anahtar false ise o türün push bildirimi gönderilmez;
-- kayıt yine bildirim kutusuna (notifications) düşer. Anahtarlar: workout, reports, health, new_reading.
alter table public.athlete_settings
  add column if not exists notif_prefs jsonb not null default '{}'::jsonb;
