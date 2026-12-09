-- v178 — EKG sonuç ekranı için kişisel YZ yorumu (kayıt başına bir kez üretilir, saklanır).
alter table public.ecg_records
  add column if not exists ai_comment text,
  add column if not exists ai_comment_at timestamptz;
