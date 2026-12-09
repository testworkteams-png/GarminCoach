-- Multi-provider AI (BYOK: Gemini / OpenAI / Anthropic) settings on user_integrations
-- Preserves existing gemini_api_key_enc compatibility and Vault AES-256 encryption.

ALTER TABLE public.user_integrations
  ADD COLUMN IF NOT EXISTS ai_provider text NOT NULL DEFAULT 'system'
    CHECK (ai_provider IN ('system', 'gemini', 'openai', 'anthropic')),
  ADD COLUMN IF NOT EXISTS ai_api_key_enc bytea,
  ADD COLUMN IF NOT EXISTS ai_model text,
  ADD COLUMN IF NOT EXISTS ai_last_tested_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_last_error text;

UPDATE public.user_integrations
SET
  ai_provider = 'gemini',
  ai_api_key_enc = gemini_api_key_enc
WHERE gemini_api_key_enc IS NOT NULL
  AND ai_api_key_enc IS NULL;

CREATE OR REPLACE FUNCTION public.set_user_ai_config(
  p_user_id uuid,
  p_ai_provider text,
  p_ai_api_key text DEFAULT NULL,
  p_update_key boolean DEFAULT false,
  p_ai_model text DEFAULT NULL,
  p_last_tested_at timestamptz DEFAULT NULL,
  p_last_error text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enc_key text;
  v_enc_val bytea;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  IF p_ai_provider IS NULL OR p_ai_provider NOT IN ('system', 'gemini', 'openai', 'anthropic') THEN
    RAISE EXCEPTION 'invalid ai_provider: %', p_ai_provider;
  END IF;

  SELECT decrypted_secret
  INTO v_enc_key
  FROM vault.decrypted_secrets
  WHERE name = 'integration_enc_key'
  LIMIT 1;

  IF v_enc_key IS NULL OR length(v_enc_key) < 32 THEN
    RAISE EXCEPTION 'integration_enc_key missing in vault.secrets';
  END IF;

  IF p_update_key AND p_ai_provider <> 'system' AND p_ai_api_key IS NOT NULL AND length(trim(p_ai_api_key)) > 0 THEN
    v_enc_val := extensions.pgp_sym_encrypt(trim(p_ai_api_key), v_enc_key, 'cipher-algo=aes256');
  ELSE
    v_enc_val := NULL;
  END IF;

  INSERT INTO public.user_integrations (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.user_integrations
  SET
    ai_provider = p_ai_provider,
    ai_model = CASE
      WHEN p_ai_provider = 'system' THEN NULL
      ELSE NULLIF(trim(coalesce(p_ai_model, '')), '')
    END,
    ai_api_key_enc = CASE
      WHEN p_ai_provider = 'system' AND p_update_key THEN NULL
      WHEN p_update_key THEN v_enc_val
      ELSE ai_api_key_enc
    END,
    gemini_api_key_enc = CASE
      WHEN p_ai_provider = 'gemini' AND p_update_key THEN v_enc_val
      WHEN p_ai_provider <> 'gemini' AND p_update_key THEN NULL
      ELSE gemini_api_key_enc
    END,
    gemini_api_key = NULL,
    ai_last_tested_at = CASE
      WHEN p_ai_provider = 'system' THEN NULL
      ELSE COALESCE(p_last_tested_at, ai_last_tested_at)
    END,
    ai_last_error = CASE
      WHEN p_ai_provider = 'system' THEN NULL
      ELSE p_last_error
    END,
    updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_ai_config(uuid, text, text, boolean, text, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_ai_config(uuid, text, text, boolean, text, timestamptz, text) TO service_role;

CREATE OR REPLACE FUNCTION public.set_user_integration_keys(
  p_user_id uuid,
  p_garmin_key text DEFAULT NULL,
  p_update_garmin boolean DEFAULT false,
  p_gemini_key text DEFAULT NULL,
  p_update_gemini boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enc_key text;
  v_gem_enc bytea;
  v_has_gem boolean;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  SELECT decrypted_secret
  INTO v_enc_key
  FROM vault.decrypted_secrets
  WHERE name = 'integration_enc_key'
  LIMIT 1;

  IF v_enc_key IS NULL OR length(v_enc_key) < 32 THEN
    RAISE EXCEPTION 'integration_enc_key missing in vault.secrets';
  END IF;

  v_has_gem := p_gemini_key IS NOT NULL AND length(trim(p_gemini_key)) > 0;
  IF p_update_gemini AND v_has_gem THEN
    v_gem_enc := extensions.pgp_sym_encrypt(trim(p_gemini_key), v_enc_key, 'cipher-algo=aes256');
  ELSE
    v_gem_enc := NULL;
  END IF;

  INSERT INTO public.user_integrations (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.user_integrations
  SET
    garmin_api_key_enc = CASE
      WHEN p_update_garmin THEN
        CASE WHEN p_garmin_key IS NOT NULL AND length(trim(p_garmin_key)) > 0
          THEN extensions.pgp_sym_encrypt(trim(p_garmin_key), v_enc_key, 'cipher-algo=aes256')
          ELSE NULL
        END
      ELSE garmin_api_key_enc
    END,
    gemini_api_key_enc = CASE
      WHEN p_update_gemini THEN v_gem_enc
      ELSE gemini_api_key_enc
    END,
    ai_provider = CASE
      WHEN p_update_gemini AND v_has_gem THEN 'gemini'
      WHEN p_update_gemini AND NOT v_has_gem AND ai_provider = 'gemini' THEN 'system'
      ELSE ai_provider
    END,
    ai_api_key_enc = CASE
      WHEN p_update_gemini AND v_has_gem THEN v_gem_enc
      WHEN p_update_gemini AND NOT v_has_gem AND ai_provider = 'gemini' THEN NULL
      ELSE ai_api_key_enc
    END,
    ai_model = CASE
      WHEN p_update_gemini AND v_has_gem THEN NULL
      WHEN p_update_gemini AND NOT v_has_gem AND ai_provider = 'gemini' THEN NULL
      ELSE ai_model
    END,
    ai_last_error = CASE
      WHEN p_update_gemini AND (v_has_gem OR ai_provider = 'gemini') THEN NULL
      ELSE ai_last_error
    END,
    ai_last_tested_at = CASE
      WHEN p_update_gemini AND NOT v_has_gem AND ai_provider = 'gemini' THEN NULL
      ELSE ai_last_tested_at
    END,
    garmin_api_key = CASE WHEN p_update_garmin THEN NULL ELSE garmin_api_key END,
    gemini_api_key = CASE WHEN p_update_gemini THEN NULL ELSE gemini_api_key END,
    updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_integration_keys(uuid, text, boolean, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_integration_keys(uuid, text, boolean, text, boolean) TO service_role;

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
  allow_system_gemini boolean,
  ai_provider text,
  ai_api_key text,
  ai_model text,
  ai_last_tested_at timestamptz,
  ai_last_error text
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
    ui.allow_system_gemini,
    ui.ai_provider,
    CASE
      WHEN ui.ai_api_key_enc IS NOT NULL AND v_enc_key IS NOT NULL
        THEN extensions.pgp_sym_decrypt(ui.ai_api_key_enc, v_enc_key)
      WHEN ui.ai_provider = 'gemini' AND ui.gemini_api_key_enc IS NOT NULL AND v_enc_key IS NOT NULL
        THEN extensions.pgp_sym_decrypt(ui.gemini_api_key_enc, v_enc_key)
      ELSE NULL
    END AS ai_api_key,
    ui.ai_model,
    ui.ai_last_tested_at,
    ui.ai_last_error
  FROM public.user_integrations ui
  WHERE p_user_id IS NULL OR ui.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_integration_secrets(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_integration_secrets(uuid) TO service_role;
