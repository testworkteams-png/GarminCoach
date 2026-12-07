-- Faz 3: 3 Katmanlı Segmentasyon (Temel / Plus / Pro) + Android Obtainium Sürüm Yapılandırması

-- 1. athlete_settings üzerine plan_tier ve plan_expires_at ekle
ALTER TABLE public.athlete_settings
  ADD COLUMN IF NOT EXISTS plan_tier text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'plus', 'pro')),
  ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;

-- 2. Mevcut kayıtlı hesapları Pro olarak koru (kullanıcılar etkilenmesin)
UPDATE public.athlete_settings
SET plan_tier = 'pro'
WHERE plan_tier = 'free';

-- 3. guard_athlete_settings_admin_cols tetikleyicisini plan_tier ve plan_expires_at sütunlarını da koruyacak şekilde güncelle
CREATE OR REPLACE FUNCTION public.guard_athlete_settings_admin_cols()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.role := OLD.role;
    NEW.is_active := OLD.is_active;
    NEW.plan_tier := OLD.plan_tier;
    NEW.plan_expires_at := OLD.plan_expires_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_athlete_settings_admin_cols ON public.athlete_settings;
CREATE TRIGGER trg_guard_athlete_settings_admin_cols
  BEFORE UPDATE ON public.athlete_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_athlete_settings_admin_cols();

REVOKE ALL ON FUNCTION public.guard_athlete_settings_admin_cols() FROM PUBLIC, anon, authenticated;

-- 4. invite_codes üzerine assigned_tier ekle
ALTER TABLE public.invite_codes
  ADD COLUMN IF NOT EXISTS assigned_tier text NOT NULL DEFAULT 'free' CHECK (assigned_tier IN ('free', 'plus', 'pro'));

-- 5. app_runtime_config tablosu (Android zorunlu minimum sürüm ve Obtainium repo yapılandırması)
CREATE TABLE IF NOT EXISTS public.app_runtime_config (
  id text PRIMARY KEY,
  min_required_version_code integer NOT NULL DEFAULT 0 CHECK (min_required_version_code >= 0),
  min_required_version_name text,
  force_update_message text,
  obtainium_repo_url text NOT NULL DEFAULT 'https://github.com/testworkteams-png/GarminCoach',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_runtime_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_runtime_config FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_runtime_config TO service_role;

INSERT INTO public.app_runtime_config (id, min_required_version_code, obtainium_repo_url)
VALUES ('android_release', 0, 'https://github.com/testworkteams-png/GarminCoach')
ON CONFLICT (id) DO NOTHING;
