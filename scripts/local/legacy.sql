-- Depoda ilk CREATE kayıtları bulunmayan iki tablo için body-scale.js alanları.
create table public.body_composition (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
  measured_at timestamptz not null, weight_kg numeric, bmi numeric, body_fat_pct numeric,
  muscle_mass_kg numeric, bone_mass_kg numeric, body_water_pct numeric, visceral_fat numeric,
  metabolic_age integer, bmr_kcal integer, protein_pct numeric, source text,
  garmin_synced boolean default false, garmin_synced_at timestamptz, garmin_sync_error text,
  created_at timestamptz default now()
);
create table public.user_settings (
  user_id uuid primary key references auth.users on delete cascade, garmin_auto_sync_scale boolean default false,
  weigh_in_reminder_enabled boolean default false, weigh_in_interval_days integer default 3,
  weigh_in_reminder_time time default '08:00', updated_at timestamptz default now()
);
alter table public.body_composition enable row level security;
alter table public.user_settings enable row level security;
create policy local_body on public.body_composition for all to authenticated using (user_id = auth.uid());
create policy local_settings on public.user_settings for all to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.body_composition, public.user_settings to authenticated, service_role;
