-- v132: Yeni APK sürümü yayımlandığında güncelleme bildirimi (telefon + Garmin saat butonları).

-- 1) Kullanıcı tercihi (varsayılan açık).
alter table public.athlete_settings
  add column if not exists app_update_notify boolean not null default true;

-- 2) Bildirim merkezi yeni türü kabul etsin.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type = any (array['MORNING_REPORT','WORKOUT_REPORT','WEEKLY_CEO','MONTHLY_CEO','HEALTH_ALERT','AI_INSIGHT','APP_UPDATE']::text[]));

-- 3) Her APK sürümü yalnızca bir kez duyurulur (Edge Function insert ... on conflict do nothing ile kilitler).
create table if not exists public.app_release_announcements (
  version_code integer primary key,
  version_name text,
  announced_at timestamptz not null default now(),
  recipients integer not null default 0
);
alter table public.app_release_announcements enable row level security;
-- Politika yok: yalnızca service role (Edge Function) erişir.

-- Yeni tablolarda varsayılan yetki yok: Edge Function (service role) erişimi açıkça verilir.
grant select, insert, update on public.app_release_announcements to service_role;
