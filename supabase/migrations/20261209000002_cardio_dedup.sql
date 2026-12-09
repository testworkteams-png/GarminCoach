-- v172 — Tansiyon / EKG çift kayıt koruması
-- 1) Aynı kullanıcıda aynı ana (measured_at) ikinci tansiyon kaydı yazılamaz: eşzamanlı
--    Health Connect senkronları (arka plan + manuel) yarışsa bile tek satır kalır.
-- 2) EKG PDF/görsel AI okumasında dosyanın SHA-256 özeti saklanır; aynı dosya tekrar
--    yüklenirse Gemini çağrılmadan mevcut kayıt döner (kota harcanmaz).

create unique index if not exists uq_bp_logs_user_measured_at
  on public.blood_pressure_logs (user_id, measured_at);

alter table public.ecg_records
  add column if not exists file_sha256 text;

create unique index if not exists uq_ecg_records_user_file_sha256
  on public.ecg_records (user_id, file_sha256)
  where file_sha256 is not null;
