-- v151 — "Seni tanıyalım" ilk giriş anketi
-- onboarding_survey: { v, goals[], freq, activities[], tracking[], checkin, tone, at }
-- onboarding_survey_due: anketin ilk girişte otomatik açılıp açılmayacağı.
--   Mevcut hesaplar false ile eklenir (anket kendiliğinden açılmaz, Ayarlar'dan açılabilir);
--   ardından varsayılan true yapılır → registerUser ile oluşan yeni hesaplarda otomatik açılır.

alter table public.athlete_settings
  add column if not exists onboarding_survey jsonb,
  add column if not exists onboarding_survey_due boolean not null default false;

alter table public.athlete_settings
  alter column onboarding_survey_due set default true;

alter table public.athlete_settings
  drop constraint if exists athlete_settings_onboarding_survey_chk;
alter table public.athlete_settings
  add constraint athlete_settings_onboarding_survey_chk
  check (
    onboarding_survey is null
    or (jsonb_typeof(onboarding_survey) = 'object' and pg_column_size(onboarding_survey) < 4096)
  );

comment on column public.athlete_settings.onboarding_survey is
  'v151 ilk giriş anketi: hedefler, sıklık, aktiviteler, takip edilenler, kontrol saati, koçluk tonu. Ana ekran düzeni ve YZ istemi bundan türetilir.';
comment on column public.athlete_settings.onboarding_survey_due is
  'true ise anket bir sonraki girişte otomatik açılır (yeni hesaplar). Tamamlanınca veya atlanınca false.';
