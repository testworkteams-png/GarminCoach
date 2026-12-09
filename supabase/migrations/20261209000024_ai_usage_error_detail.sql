-- v207 — Başarısız YZ çağrısının deneme özeti (ör. "models/gemini-3.6-flash:HTTP_400:<sağlayıcı mesajı>").
-- Yalnız ham olaylarda tutulur (90 gün); özet tabloya katlanmaz. API anahtarı içermez.
alter table public.ai_usage_events add column if not exists error_detail text;
