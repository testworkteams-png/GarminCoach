-- Tam doğum tarihi (gg.aa.yyyy) + Pro şerit rozetinde burç sembolü tercihi
alter table public.athlete_settings
  add column if not exists birth_date date,
  add column if not exists show_zodiac_badge boolean not null default true;

alter table public.athlete_settings
  drop constraint if exists athlete_settings_birth_date_range;
alter table public.athlete_settings
  add constraint athlete_settings_birth_date_range
  check (birth_date is null or birth_date >= date '1920-01-01');
