-- v141: Arka plan telefon konumu (APK), uygulama son açılış zamanı ve yönetici onaylı şifre sıfırlama.

-- 1) Arka plan konum paylaşımı (kullanıcı açıkça açar) ve son uygulama açılışı.
alter table public.athlete_settings
  add column if not exists bg_location_enabled boolean not null default false,
  add column if not exists last_app_open_at timestamptz;

-- 2) Bildirim merkezi yönetici uyarısı türünü kabul etsin (şifre sıfırlama talebi).
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type = any (array['MORNING_REPORT','WORKOUT_REPORT','WEEKLY_CEO','MONTHLY_CEO','HEALTH_ALERT','AI_INSIGHT','APP_UPDATE','ADMIN_ALERT']::text[]));

-- 3) Şifre sıfırlama talepleri: kullanıcı talep eder, yönetici tek kullanımlık 6 haneli kod üretir.
--    Kod yalnızca hash olarak saklanır; 30 dk geçerli, 5 hatalı denemede kilitlenir.
create table if not exists public.password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'code_issued', 'used', 'expired', 'cancelled', 'locked')),
  code_hash text,
  code_expires_at timestamptz,
  attempts integer not null default 0,
  requested_at timestamptz not null default now(),
  issued_at timestamptz,
  issued_by uuid,
  used_at timestamptz
);
create index if not exists password_reset_requests_user_idx
  on public.password_reset_requests (user_id, requested_at desc);
create index if not exists password_reset_requests_open_idx
  on public.password_reset_requests (status)
  where status in ('pending', 'code_issued');
alter table public.password_reset_requests enable row level security;
-- Politika yok: yalnızca service role (Edge Function) erişir.
grant select, insert, update, delete on public.password_reset_requests to service_role;
