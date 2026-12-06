-- Security hardening (privileges, parent-owned RLS, AI_INSIGHT notification type) & performance indexes

REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

REVOKE ALL ON public.ai_insights, public.body_composition, public.lab_ai_overview, public.lab_reports, public.lab_results, public.medication_logs, public.medications, public.user_settings FROM anon;

REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT DELETE ON public.notifications TO authenticated;

DROP POLICY IF EXISTS medications_owner_all ON public.medications;
CREATE POLICY medications_owner_all ON public.medications
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS medication_logs_owner_all ON public.medication_logs;
CREATE POLICY medication_logs_owner_all ON public.medication_logs
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.medications m
      WHERE m.id = medication_id AND m.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS lab_reports_owner_all ON public.lab_reports;
CREATE POLICY lab_reports_owner_all ON public.lab_reports
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS lab_results_owner_all ON public.lab_results;
CREATE POLICY lab_results_owner_all ON public.lab_results
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.lab_reports r
      WHERE r.id = report_id AND r.user_id = (select auth.uid())
    )
  );

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('MORNING_REPORT', 'WORKOUT_REPORT', 'WEEKLY_CEO', 'MONTHLY_CEO', 'HEALTH_ALERT', 'AI_INSIGHT'));

CREATE INDEX IF NOT EXISTS idx_activities_user_unnotified
  ON public.activities (user_id, start_time_local DESC)
  WHERE post_workout_notified_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_ai_insights_user_created
  ON public.ai_insights (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lab_results_user_report
  ON public.lab_results (user_id, report_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_report_date
  ON public.notifications (user_id, report_date DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_payload_gin
  ON public.notifications USING gin (payload jsonb_path_ops);

DROP INDEX IF EXISTS
  public.idx_daily_biometrics_log_date_desc,
  public.idx_activities_start_time_desc,
  public.idx_activities_type,
  public.idx_weekly_strategies_week_desc,
  public.idx_sync_logs_created_desc;
