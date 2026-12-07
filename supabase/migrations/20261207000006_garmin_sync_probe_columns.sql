-- Garmin "değişince senkronla" (garminSyncProbe) için durum sütunları
-- garmin_last_device_sync_at : Garmin usersummary.lastSyncTimestampGMT — saatin Garmin'e son yükleme zamanı (her tam senkronda güncellenir)
-- auto_sync_last_full_at     : Cron yoklamasının tetiklediği son tam analiz zamanı (3 saatlik güvenlik ağı / HC 30 dk ritmi için)
ALTER TABLE public.user_integrations
  ADD COLUMN IF NOT EXISTS garmin_last_device_sync_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_sync_last_full_at timestamptz;
