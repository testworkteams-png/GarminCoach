-- web v240 / engine v103 — "Hesabımı sil" (Ayarlar › Hesap › Veri ve gizlilik).
-- Kullanıcı şifresi + "SİL" ile talep eder → deletion_requested_at yazılır, hesap kapanır (push belirteçleri silinir,
-- zamanlayıcı işleri atlar). 7 gün içinde giriş yapıp iptal edebilir. 7. günden sonra günlük cron
-- (account_deletion_purge) motorun purgeDeletedAccounts işlemini çağırır: Mücadele grupları en eski üyeye devredilir,
-- depolama dosyaları ve FK'sız kullanım kayıtları silinir, auth kullanıcısı silinir (diğer tablolar ON DELETE CASCADE).
alter table public.athlete_settings add column if not exists deletion_requested_at timestamptz;
