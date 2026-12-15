-- v381 — Uygulama geri bildirimleri (Sen → Geri bildirim). Yazma ve okuma yalnız garmin-coach-engine (service role) üzerinden:
-- kullanıcı gönderir, YZ sınıflar (uygun / belirsiz / saçma), yönetici inceler ve işaretlileri onayla temizler.
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 3 and 1000),
  app_version text check (app_version is null or char_length(app_version) <= 24),
  status text not null default 'pending' check (status in ('pending', 'fits', 'unclear', 'nonsense')),
  kind text check (kind in ('hata', 'ozellik', 'tasarim', 'veri', 'diger')),
  feasible text check (feasible in ('yes', 'partly', 'no')),
  ai_summary text check (ai_summary is null or char_length(ai_summary) <= 200),
  ai_reason text check (ai_reason is null or char_length(ai_reason) <= 200),
  classified_by text check (classified_by in ('ai', 'rule')),
  classified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists app_feedback_created_idx on public.app_feedback (created_at desc);
create index if not exists app_feedback_user_idx on public.app_feedback (user_id, created_at desc);

-- İstemci doğrudan erişemez (politika yok); Edge Function service role ile çalışır.
alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant select, insert, update, delete on public.app_feedback to service_role;
