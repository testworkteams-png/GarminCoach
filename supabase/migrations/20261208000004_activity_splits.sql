-- v147+: Antrenman detayı km bölümleri (garmin-coach-engine activitySplits önbelleği)
-- null = henüz çekilmedi; {source, unit_m, items:[...], fetched_at}
alter table public.activities add column if not exists splits jsonb;
