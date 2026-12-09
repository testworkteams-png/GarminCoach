-- web v204 / garmin-coach-engine v90 / APK v1.0.43 — Otomatik algılanan hareketler antrenman sayılmaz.
-- Fitbit, Samsung Health ve Google Fit gün içindeki yürümeyi kendiliğinden "egzersiz oturumu" olarak
-- Health Connect'e yazar. Kullanıcı başlatmadığı bu oturumlar için antrenman raporu bildirimi gönderilmez;
-- kayıt günlük hareket olarak saklanır ve arayüzde "Otomatik algılandı" olarak gösterilir.
alter table public.activities
  add column if not exists auto_detected boolean not null default false,
  add column if not exists recording_method smallint,
  add column if not exists source_app text;

comment on column public.activities.auto_detected is
  'true = saat/telefon tarafından otomatik algılanan hareket (kullanıcı başlatmadı); antrenman bildirimi gönderilmez.';
comment on column public.activities.recording_method is
  'Health Connect Metadata.recordingMethod: 0 bilinmiyor, 1 kullanıcı başlattı, 2 otomatik, 3 elle girildi. Garmin kayıtlarında boş.';
comment on column public.activities.source_app is
  'Kaydı Health Connect''e yazan uygulamanın paket adı (ör. com.fitbit.FitbitMobile).';
