-- Eski alımlara bugünkü planın dozu atanmaz.
alter table public.medication_logs add column if not exists dose_snapshot text;
