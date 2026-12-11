-- ai-insights-engine v30 — Günlük içgörü yedek metni yeniden denemesi. Ortak YZ havuzu geçici hata verdiğinde kaydedilen kural tabanlı
-- içgörü işaretlenir; cronDispatch (her 15 dk) en erken ai_retry_at'te, günde en çok 3 kez YZ'yi yeniden dener ve
-- başarılı olursa aynı satırı günceller. Kullanıcı uygulamayı açtığında yeniden deneme yapılmaz (beklemez).
alter table public.ai_insights
  add column if not exists ai_retry_at timestamptz,
  add column if not exists ai_retry_count smallint not null default 0;

create index if not exists ai_insights_retry_due_idx
  on public.ai_insights (date, ai_retry_at)
  where ai_retry_at is not null;
