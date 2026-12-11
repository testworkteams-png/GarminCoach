-- v266 — Yönetici paneli kullanıcı teşhisi: tek kullanıcı için veri kapsamı (veri türü başına son kayıt, son 30 günde
-- dolu gün, kaynak), Health Connect teşhisi, son eşitleme kayıtları, bildirim kayıtları, YZ hataları ve entegrasyon durumu.
-- Ham sağlık değerleri döndürülmez; yalnızca tarih, sayı ve durum.
create or replace function public.admin_user_debug(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since date := (now() at time zone 'Europe/Istanbul')::date - 30;
  v jsonb;
begin
  if coalesce(
       nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
       current_setting('request.jwt.claim.role', true),
       ''
     ) <> 'service_role'
     and not (
       (select auth.uid()) = 'c4953941-0b4f-42b1-b18c-a3c8693aa32f'::uuid
       or exists (
         select 1 from public.athlete_settings a
         where a.user_id = (select auth.uid()) and a.role = 'admin' and a.is_active is not false
       )
     ) then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;

  with
  bio as (
    select log_date, sleep_seconds, max_hr, rhr, steps, hrv_nightly_avg, spo2_avg,
           sleep_respiration_avg, vo2_max, skin_temp_deviation
    from public.daily_biometrics where user_id = p_user_id
  ),
  ddm as (
    select log_date, source, metrics from public.device_daily_metrics where user_id = p_user_id
  ),
  cov(key, last_at, days30, sources) as (
    select 'sleep', max(log_date)::text, count(*) filter (where log_date >= v_since),
           (select jsonb_agg(distinct source) from ddm where metrics ? 'sleep_seconds')
      from bio where coalesce(sleep_seconds, 0) > 0
    union all
    select 'heart_rate', max(log_date)::text, count(*) filter (where log_date >= v_since), null
      from bio where max_hr is not null
    union all
    select 'resting_hr', max(log_date)::text, count(*) filter (where log_date >= v_since),
           (select jsonb_agg(distinct source) from ddm where metrics ? 'rhr')
      from bio where rhr is not null
    union all
    select 'steps', max(log_date)::text, count(*) filter (where log_date >= v_since),
           (select jsonb_agg(distinct source) from ddm where metrics ? 'steps')
      from bio where coalesce(steps, 0) > 0
    union all
    select 'exercise', max(start_time_local)::text, count(distinct start_time_local::date) filter (where start_time_local::date >= v_since),
           jsonb_agg(distinct source_app) filter (where source_app is not null)
      from public.activities where user_id = p_user_id
    union all
    select 'hrv', max(log_date)::text, count(*) filter (where log_date >= v_since),
           (select jsonb_agg(distinct source) from ddm where metrics ? 'hrv_nightly_avg')
      from bio where hrv_nightly_avg is not null
    union all
    select 'spo2', max(log_date)::text, count(*) filter (where log_date >= v_since), null
      from bio where spo2_avg is not null
    union all
    select 'respiration', max(log_date)::text, count(*) filter (where log_date >= v_since),
           (select jsonb_agg(distinct source) from ddm where metrics ? 'sleep_respiration_avg')
      from bio where sleep_respiration_avg is not null
    union all
    select 'vo2max', max(log_date)::text, count(*) filter (where log_date >= v_since), null
      from bio where vo2_max is not null
    union all
    select 'skin_temp', max(log_date)::text, count(*) filter (where log_date >= v_since), null
      from bio where skin_temp_deviation is not null
    union all
    select 'blood_pressure', max(measured_at)::text, count(distinct measured_at::date) filter (where measured_at::date >= v_since),
           jsonb_agg(distinct coalesce(origin_app, source)) filter (where coalesce(origin_app, source) is not null)
      from public.blood_pressure_logs where user_id = p_user_id
    union all
    select 'weight', max(measured_at)::text, count(distinct measured_at::date) filter (where measured_at::date >= v_since),
           jsonb_agg(distinct source) filter (where source is not null)
      from public.body_composition where user_id = p_user_id and weight_kg is not null
    union all
    select 'body_fat', max(measured_at)::text, count(distinct measured_at::date) filter (where measured_at::date >= v_since),
           jsonb_agg(distinct source) filter (where source is not null)
      from public.body_composition where user_id = p_user_id and body_fat_pct is not null
    union all
    select 'menstruation', max(start_date)::text, count(*) filter (where start_date >= v_since),
           jsonb_agg(distinct source) filter (where source is not null)
      from public.menstrual_cycles where user_id = p_user_id
    union all
    select 'ecg', max(recorded_at)::text, count(distinct recorded_at::date) filter (where recorded_at::date >= v_since),
           jsonb_agg(distinct coalesce(device, source)) filter (where coalesce(device, source) is not null)
      from public.ecg_records where user_id = p_user_id
    union all
    select 'hydration', max(log_date)::text, count(distinct log_date) filter (where log_date >= v_since),
           jsonb_agg(distinct source) filter (where source is not null)
      from public.hydration_logs where user_id = p_user_id
  )
  select jsonb_build_object(
    'coverage', (select jsonb_agg(jsonb_build_object('key', key, 'last_at', last_at, 'days30', days30, 'sources', coalesce(sources, '[]'::jsonb))) from cov),
    'hc_diagnostics', (select s.hc_diagnostics from public.athlete_settings s where s.user_id = p_user_id),
    'client', (select jsonb_build_object(
        'client_info', s.client_info, 'client_info_apk', s.client_info_apk, 'last_app_open_at', s.last_app_open_at,
        'device_brand', s.device_brand, 'device_model', s.device_model, 'device_capabilities', s.device_capabilities,
        'gender', s.gender, 'daily_notification_enabled', s.daily_notification_enabled, 'notification_time', s.notification_time,
        'bg_location_enabled', s.bg_location_enabled, 'location_source', s.location_source, 'has_legacy_fcm', s.fcm_token is not null,
        'onboarding_completed', s.onboarding_completed)
      from public.athlete_settings s where s.user_id = p_user_id),
    'integration', (select jsonb_build_object(
        'connection_status', i.connection_status, 'last_error', i.last_error, 'last_tested_at', i.last_tested_at,
        'garmin_last_device_sync_at', i.garmin_last_device_sync_at, 'auto_sync_last_full_at', i.auto_sync_last_full_at,
        'ai_provider', i.ai_provider, 'ai_last_error', i.ai_last_error, 'ai_last_tested_at', i.ai_last_tested_at)
      from public.user_integrations i where i.user_id = p_user_id),
    'push', (select coalesce(jsonb_agg(jsonb_build_object('platform', t.platform, 'device_name', t.device_name, 'enabled', t.enabled, 'updated_at', t.updated_at) order by t.updated_at desc), '[]'::jsonb)
      from public.user_push_tokens t where t.user_id = p_user_id),
    'sync', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
        select l.created_at, l.job_type, l.status, l.details from public.sync_logs l
        where l.user_id = p_user_id order by l.created_at desc limit 20) x),
    'sync_fail_7d', (select count(*) from public.sync_logs l
        where l.user_id = p_user_id and l.created_at > now() - interval '7 days'
          and l.status <> 'OK' and l.status not like 'SKIPPED%' and l.status <> 'CANCELLED'),
    'ai_errors', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
        select e.created_at, e.feature, e.provider, e.error_code, e.http_status, e.error_detail from public.ai_usage_events e
        where e.user_id = p_user_id and e.ok = false order by e.created_at desc limit 10) x)
  ) into v;
  return v;
end;
$$;

revoke all on function public.admin_user_debug(uuid) from public;
revoke all on function public.admin_user_debug(uuid) from anon;
grant execute on function public.admin_user_debug(uuid) to authenticated, service_role;
