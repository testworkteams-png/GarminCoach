-- S1 (web v203 / garmin-coach-engine v89) — Kayıt sadeleştirme
-- Kayıt formu artık doğum tarihi istemiyor; doğum yılı bilinmiyorsa sahte bir değer (1988/1990)
-- yazılmamalı ki yaş tabanlı hesaplar (nabız bölgesi, sağlık yaşı, YZ istemleri) yanlış çalışmasın.
-- Uygulama ve motor boş değeri "bilinmiyor" olarak ele alır; "Profilini tamamla" kartı sonradan ister.
-- Mevcut satırlara dokunulmaz.
alter table public.athlete_settings
  alter column birth_year drop not null,
  alter column birth_year drop default;

comment on column public.athlete_settings.birth_year is
  'Doğum yılı (birth_date ile birlikte yazılır). Boş = bilinmiyor; kayıtta sorulmaz (S1, v203).';
