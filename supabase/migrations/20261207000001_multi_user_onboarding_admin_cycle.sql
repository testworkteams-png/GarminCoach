-- Faz 1: Çoklu Kullanıcı, Davetli Kayıt, Profil/Cihaz Yetenekleri, Yönetim Paneli ve Kadın Sağlığı (Regl Döngüsü)

-- 1. athlete_settings yeni sütunlar
ALTER TABLE public.athlete_settings
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS gender text NOT NULL DEFAULT 'unspecified' CHECK (gender IN ('female', 'male', 'other', 'unspecified')),
  ADD COLUMN IF NOT EXISTS show_gender_badge boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS height_cm numeric(5,1) CHECK (height_cm IS NULL OR (height_cm >= 80 AND height_cm <= 250)),
  ADD COLUMN IF NOT EXISTS weight_kg numeric(5,2) CHECK (weight_kg IS NULL OR (weight_kg >= 25 AND weight_kg <= 300)),
  ADD COLUMN IF NOT EXISTS focus_mode text NOT NULL DEFAULT 'sport' CHECK (focus_mode IN ('sport', 'health', 'daily')),
  ADD COLUMN IF NOT EXISTS device_brand text NOT NULL DEFAULT 'garmin' CHECK (device_brand IN ('garmin', 'samsung', 'fitbit', 'other')),
  ADD COLUMN IF NOT EXISTS device_model text,
  ADD COLUMN IF NOT EXISTS device_capabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS adaptive_baselines boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cycle_length_days integer NOT NULL DEFAULT 28 CHECK (cycle_length_days >= 18 AND cycle_length_days <= 45),
  ADD COLUMN IF NOT EXISTS period_length_days integer NOT NULL DEFAULT 5 CHECK (period_length_days >= 2 AND period_length_days <= 12);

-- 2. Owner (Ali) backfill
UPDATE public.athlete_settings
SET
  role = 'admin',
  is_active = true,
  gender = 'male',
  focus_mode = 'sport',
  device_brand = 'garmin',
  adaptive_baselines = false,
  onboarding_completed = true
WHERE user_id = 'c4953941-0b4f-42b1-b18c-a3c8693aa32f';

-- 3. Yetki yükseltme koruması: authenticated kullanıcı kendi role/is_active sütununu değiştiremez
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
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_athlete_settings_admin_cols ON public.athlete_settings;
CREATE TRIGGER trg_guard_athlete_settings_admin_cols
  BEFORE UPDATE ON public.athlete_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_athlete_settings_admin_cols();

-- 4. user_integrations yeni sütunlar (Faz 1 + Faz 2 hazırlık)
ALTER TABLE public.user_integrations
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'garmin' CHECK (provider IN ('garmin', 'fitbit', 'health_connect', 'apple_health')),
  ADD COLUMN IF NOT EXISTS allow_system_gemini boolean NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS public.get_user_integration_secrets(uuid);
CREATE FUNCTION public.get_user_integration_secrets(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  user_id uuid,
  garmin_api_base_url text,
  garmin_api_key text,
  gemini_api_key text,
  use_owner_default boolean,
  connection_status text,
  last_error text,
  last_tested_at timestamptz,
  updated_at timestamptz,
  garmin_bearer_token text,
  garmin_bearer_expires_at timestamptz,
  provider text,
  allow_system_gemini boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enc_key text;
BEGIN
  SELECT decrypted_secret
  INTO v_enc_key
  FROM vault.decrypted_secrets
  WHERE name = 'integration_enc_key'
  LIMIT 1;

  RETURN QUERY
  SELECT
    ui.user_id,
    ui.garmin_api_base_url,
    CASE
      WHEN ui.garmin_api_key_enc IS NOT NULL AND v_enc_key IS NOT NULL
        THEN extensions.pgp_sym_decrypt(ui.garmin_api_key_enc, v_enc_key)
      ELSE ui.garmin_api_key
    END AS garmin_api_key,
    CASE
      WHEN ui.gemini_api_key_enc IS NOT NULL AND v_enc_key IS NOT NULL
        THEN extensions.pgp_sym_decrypt(ui.gemini_api_key_enc, v_enc_key)
      ELSE ui.gemini_api_key
    END AS gemini_api_key,
    ui.use_owner_default,
    ui.connection_status,
    ui.last_error,
    ui.last_tested_at,
    ui.updated_at,
    ui.garmin_bearer_token,
    ui.garmin_bearer_expires_at,
    ui.provider,
    ui.allow_system_gemini
  FROM public.user_integrations ui
  WHERE p_user_id IS NULL OR ui.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_integration_secrets(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_integration_secrets(uuid) TO service_role;

-- 5. invite_codes tablosu (sadece service_role erişir)
CREATE TABLE IF NOT EXISTS public.invite_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  label text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses >= 1 AND max_uses <= 100),
  used_count integer NOT NULL DEFAULT 0,
  allow_system_gemini boolean NOT NULL DEFAULT true,
  default_device_brand text NOT NULL DEFAULT 'garmin',
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invite_codes_active_code
  ON public.invite_codes (code)
  WHERE is_active = true;

ALTER TABLE public.invite_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.invite_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invite_codes TO service_role;

-- 6. menstrual_cycles tablosu (kullanıcı izole RLS)
CREATE TABLE IF NOT EXISTS public.menstrual_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date,
  flow_intensity text CHECK (flow_intensity IS NULL OR flow_intensity IN ('light', 'medium', 'heavy', 'spotting')),
  symptoms text[] NOT NULL DEFAULT '{}'::text[],
  mood text,
  notes text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'garmin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, start_date)
);

CREATE INDEX IF NOT EXISTS idx_menstrual_cycles_user_date
  ON public.menstrual_cycles (user_id, start_date DESC);

ALTER TABLE public.menstrual_cycles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menstrual_cycles_select_own ON public.menstrual_cycles;
CREATE POLICY menstrual_cycles_select_own ON public.menstrual_cycles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS menstrual_cycles_insert_own ON public.menstrual_cycles;
CREATE POLICY menstrual_cycles_insert_own ON public.menstrual_cycles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS menstrual_cycles_update_own ON public.menstrual_cycles;
CREATE POLICY menstrual_cycles_update_own ON public.menstrual_cycles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS menstrual_cycles_delete_own ON public.menstrual_cycles;
CREATE POLICY menstrual_cycles_delete_own ON public.menstrual_cycles
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menstrual_cycles TO authenticated, service_role;
