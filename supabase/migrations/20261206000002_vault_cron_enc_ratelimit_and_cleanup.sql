-- Item #3: Move pg_net out of public schema into extensions schema
DROP EXTENSION IF EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA net TO postgres, service_role;

-- Items #1, #2, #4: Ensure CSPRNG secrets exist in Supabase Vault
DO $$
DECLARE
  v_name text;
  v_desc text;
  v_pairs text[][] := ARRAY[
    ARRAY['cron_secret', 'Shared x-cron-secret for pg_cron Edge Function triggers'],
    ARRAY['notif_action_hmac_secret', 'HMAC-SHA256 signing key for revocable native notification action tokens'],
    ARRAY['integration_enc_key', 'PGP symmetric encryption key for user_integrations API credentials']
  ];
BEGIN
  FOR i IN 1 .. array_length(v_pairs, 1) LOOP
    v_name := v_pairs[i][1];
    v_desc := v_pairs[i][2];
    IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = v_name) THEN
      PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), v_name, v_desc);
    END IF;
  END LOOP;
END $$;

-- Item #1: Constant-length SHA-256 comparison RPC for x-cron-secret verification (service_role only)
CREATE OR REPLACE FUNCTION public.verify_cron_secret(provided text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_secret text;
BEGIN
  IF provided IS NULL OR length(trim(provided)) < 32 THEN
    RETURN false;
  END IF;

  SELECT decrypted_secret
  INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'cron_secret'
  LIMIT 1;

  IF v_secret IS NULL OR length(v_secret) < 32 THEN
    RETURN false;
  END IF;

  RETURN extensions.digest(trim(provided), 'sha256') = extensions.digest(v_secret, 'sha256');
END;
$$;

REVOKE ALL ON FUNCTION public.verify_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_cron_secret(text) TO service_role;

-- Item #1: Attach Vault x-cron-secret header to all 6 existing pg_cron jobs
DO $$
DECLARE
  v_cron_secret text;
  v_hdr text;
BEGIN
  SELECT decrypted_secret
  INTO v_cron_secret
  FROM vault.decrypted_secrets
  WHERE name = 'cron_secret'
  LIMIT 1;

  v_hdr := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-cron-secret', v_cron_secret
  )::text;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 1) THEN
    PERFORM cron.alter_job(
      job_id := 1,
      command := format($cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := %L::jsonb,
    body := '{"action":"gunlukGarminAnalizi"}'::jsonb
  );
$cmd$, v_hdr)
    );
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 2) THEN
    PERFORM cron.alter_job(
      job_id := 2,
      command := format($cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := %L::jsonb,
    body := '{"action":"dokumaniSessizGuncelle"}'::jsonb
  );
$cmd$, v_hdr)
    );
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 4) THEN
    PERFORM cron.alter_job(
      job_id := 4,
      command := format($cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := %L::jsonb,
    body := '{"action":"haftalikStratejiBulteni"}'::jsonb
  );
$cmd$, v_hdr)
    );
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 5) THEN
    PERFORM cron.alter_job(
      job_id := 5,
      command := format($cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := %L::jsonb,
    body := '{"action":"aylikCeoRaporu"}'::jsonb
  );
$cmd$, v_hdr)
    );
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 6) THEN
    PERFORM cron.alter_job(
      job_id := 6,
      command := format($cmd$
  select net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
    headers := %L::jsonb,
    body := '{"action":"yeniAntrenmanKontrol"}'::jsonb
  );
$cmd$, v_hdr)
    );
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobid = 7) THEN
    PERFORM cron.alter_job(
      job_id := 7,
      command := format($cmd$
  SELECT net.http_post(
    url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/ai-insights-engine',
    headers := %L::jsonb,
    body := '{"action":"cronDispatch"}'::jsonb
  );
$cmd$, v_hdr)
    );
  END IF;
END $$;

-- Item #2: Revocable notification action token version & scoped Vault secret accessor
ALTER TABLE public.athlete_settings
  ADD COLUMN IF NOT EXISTS notif_token_version integer NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.get_vault_secret(p_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_val text;
BEGIN
  IF p_name NOT IN ('notif_action_hmac_secret', 'integration_enc_key') THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret
  INTO v_val
  FROM vault.decrypted_secrets
  WHERE name = p_name
  LIMIT 1;

  RETURN v_val;
END;
$$;

REVOKE ALL ON FUNCTION public.get_vault_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_vault_secret(text) TO service_role;

-- Item #4: Encrypted columns on user_integrations + backfill + service_role RPCs
ALTER TABLE public.user_integrations
  ADD COLUMN IF NOT EXISTS garmin_api_key_enc bytea,
  ADD COLUMN IF NOT EXISTS gemini_api_key_enc bytea;

DO $$
DECLARE
  v_enc_key text;
BEGIN
  SELECT decrypted_secret
  INTO v_enc_key
  FROM vault.decrypted_secrets
  WHERE name = 'integration_enc_key'
  LIMIT 1;

  IF v_enc_key IS NULL OR length(v_enc_key) < 32 THEN
    RAISE EXCEPTION 'integration_enc_key missing in vault.secrets';
  END IF;

  UPDATE public.user_integrations
  SET
    garmin_api_key_enc = CASE
      WHEN garmin_api_key IS NOT NULL AND length(trim(garmin_api_key)) > 0
      THEN extensions.pgp_sym_encrypt(trim(garmin_api_key), v_enc_key, 'cipher-algo=aes256')
      ELSE garmin_api_key_enc
    END,
    gemini_api_key_enc = CASE
      WHEN gemini_api_key IS NOT NULL AND length(trim(gemini_api_key)) > 0
      THEN extensions.pgp_sym_encrypt(trim(gemini_api_key), v_enc_key, 'cipher-algo=aes256')
      ELSE gemini_api_key_enc
    END,
    garmin_api_key = NULL,
    gemini_api_key = NULL
  WHERE garmin_api_key IS NOT NULL OR gemini_api_key IS NOT NULL;
END $$;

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
      WHEN p_update_gemini THEN
        CASE WHEN p_gemini_key IS NOT NULL AND length(trim(p_gemini_key)) > 0
          THEN extensions.pgp_sym_encrypt(trim(p_gemini_key), v_enc_key, 'cipher-algo=aes256')
          ELSE NULL
        END
      ELSE gemini_api_key_enc
    END,
    garmin_api_key = CASE WHEN p_update_garmin THEN NULL ELSE garmin_api_key END,
    gemini_api_key = CASE WHEN p_update_gemini THEN NULL ELSE gemini_api_key END,
    updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_integration_keys(uuid, text, boolean, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_integration_keys(uuid, text, boolean, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.get_user_integration_secrets(p_user_id uuid DEFAULT NULL)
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
  garmin_bearer_expires_at timestamptz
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
    ui.garmin_bearer_expires_at
  FROM public.user_integrations ui
  WHERE p_user_id IS NULL OR ui.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_integration_secrets(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_integration_secrets(uuid) TO service_role;

-- Item #4: Per-user AI rate-limiting table & atomic quota RPC (service_role only)
CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  window_date date NOT NULL,
  req_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, action, window_date)
);

ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_ai_quota(
  p_user_id uuid,
  p_action text,
  p_limit integer,
  p_window_date date DEFAULT (now() AT TIME ZONE 'Europe/Istanbul')::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
  v_date date := COALESCE(p_window_date, (now() AT TIME ZONE 'Europe/Istanbul')::date);
BEGIN
  IF p_user_id IS NULL OR p_action IS NULL OR p_limit IS NULL OR p_limit <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'remaining', 0, 'limit', COALESCE(p_limit, 0));
  END IF;

  INSERT INTO public.ai_rate_limits AS rl (user_id, action, window_date, req_count, updated_at)
  VALUES (p_user_id, p_action, v_date, 1, now())
  ON CONFLICT (user_id, action, window_date)
  DO UPDATE
    SET req_count = rl.req_count + 1,
        updated_at = now()
    WHERE rl.req_count < p_limit
  RETURNING rl.req_count INTO v_count;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'remaining', 0, 'limit', p_limit);
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'count', v_count,
    'remaining', GREATEST(0, p_limit - v_count),
    'limit', p_limit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_quota(uuid, text, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(uuid, text, integer, date) TO service_role;

-- Item #7: Weekly retention cleanup for sync_logs (30 days) and ai_rate_limits (14 days)
DO $$
DECLARE
  v_existing_id bigint;
BEGIN
  SELECT jobid INTO v_existing_id
  FROM cron.job
  WHERE jobname = 'garmin_sync_logs_cleanup'
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing_id);
  END IF;

  PERFORM cron.schedule(
    'garmin_sync_logs_cleanup',
    '0 3 * * 0',
    $cleanup$
      DELETE FROM public.sync_logs WHERE created_at < now() - interval '30 days';
      DELETE FROM public.ai_rate_limits WHERE window_date < (now() AT TIME ZONE 'Europe/Istanbul')::date - 14;
    $cleanup$
  );
END $$;
