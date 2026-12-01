-- Security hardening: notifications constraints/RLS, Vault-backed CRON_SECRET, and pg_cron secret headers

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type = ANY (ARRAY[
    'MORNING_REPORT'::text,
    'WORKOUT_REPORT'::text,
    'WEEKLY_CEO'::text,
    'MONTHLY_CEO'::text,
    'HEALTH_ALERT'::text,
    'AI_INSIGHT'::text
  ]));

REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.notifications FROM authenticated, anon;

DROP POLICY IF EXISTS notifications_own_delete ON public.notifications;
CREATE POLICY notifications_own_delete
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'cron_dispatch_secret') THEN
    PERFORM vault.create_secret(
      md5(random()::text || clock_timestamp()::text || txid_current()::text) ||
      md5(clock_timestamp()::text || random()::text || pg_backend_pid()::text),
      'cron_dispatch_secret',
      'Shared secret header for pg_cron -> Supabase Edge Functions'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.verify_cron_secret(provided text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  expected text;
BEGIN
  IF provided IS NULL OR length(provided) < 16 THEN
    RETURN false;
  END IF;
  SELECT decrypted_secret INTO expected
  FROM vault.decrypted_secrets
  WHERE name = 'cron_dispatch_secret'
  LIMIT 1;
  IF expected IS NULL OR length(expected) < 16 THEN
    RETURN false;
  END IF;
  RETURN expected = provided;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_cron_secret(text) TO service_role;

SELECT cron.alter_job(
  1,
  command := $cron$
    SELECT net.http_post(
      url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_dispatch_secret' LIMIT 1)
      ),
      body := '{"action":"gunlukGarminAnalizi"}'::jsonb
    );
  $cron$
);

SELECT cron.alter_job(
  2,
  command := $cron$
    SELECT net.http_post(
      url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_dispatch_secret' LIMIT 1)
      ),
      body := '{"action":"dokumaniSessizGuncelle"}'::jsonb
    );
  $cron$
);

SELECT cron.alter_job(
  4,
  command := $cron$
    SELECT net.http_post(
      url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_dispatch_secret' LIMIT 1)
      ),
      body := '{"action":"haftalikStratejiBulteni"}'::jsonb
    );
  $cron$
);

SELECT cron.alter_job(
  5,
  command := $cron$
    SELECT net.http_post(
      url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_dispatch_secret' LIMIT 1)
      ),
      body := '{"action":"aylikCeoRaporu"}'::jsonb
    );
  $cron$
);

SELECT cron.alter_job(
  6,
  command := $cron$
    SELECT net.http_post(
      url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/garmin-coach-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_dispatch_secret' LIMIT 1)
      ),
      body := '{"action":"yeniAntrenmanKontrol"}'::jsonb
    );
  $cron$
);

SELECT cron.alter_job(
  7,
  command := $cron$
    SELECT net.http_post(
      url := 'https://htooqswstuuzslvrgxsx.supabase.co/functions/v1/ai-insights-engine',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_dispatch_secret' LIMIT 1)
      ),
      body := '{"action":"cronDispatch"}'::jsonb
    );
  $cron$
);
