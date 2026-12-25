-- v594 — Yapay zekâ izni: sağlık verisi yapay zekâ sağlayıcısına ancak kullanıcı açıkça izin verince gider.
-- ai_consent: null = izin sorulmadan önce açılmış hesap (bugünkü davranış), false = kapalı, true = izin verdi.
-- ai_consent_at: kullanıcının yanıt verdiği an. Boşsa Pulvenia uygulaması izni sorar.
-- Sıra: önce bu SQL, sonra Edge işlevleri (işlevler ai_consent sütununu okur).
alter table public.athlete_settings
  add column if not exists ai_consent boolean,
  add column if not exists ai_consent_at timestamptz;
