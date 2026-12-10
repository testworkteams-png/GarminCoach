-- v238 — Kişisel hedefler (Ayarlar › Profil › Hedeflerim): {steps_daily, active_week_min, weight_kg}.
-- Boş anahtar = varsayılan (10.000 adım, haftada 150 dk; kilo hedefi yok). İstemci doğrudan yazar (kendi satırı).
alter table public.athlete_settings
  add column if not exists goals jsonb not null default '{}'::jsonb;
