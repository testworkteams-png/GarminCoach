-- v177 — EKG sonuç ekranı için cihaz adı ve kayıt süresi (PDF'ten Gemini ile okunur).
alter table public.ecg_records
  add column if not exists device text,
  add column if not exists duration_s smallint check (duration_s is null or duration_s between 5 and 600);
