-- Yönetim Paneli · Veritabanı Sağlığı: 'işlem içinde boşta' sayacı yalnız 30 sn'den uzun bekleyenleri sayar.
-- PostgREST her isteği BEGIN…COMMIT içinde çalıştırır; paralel panel istekleri ms'lik ara durumda yakalanıp yanlış uyarı veriyordu.
create or replace function public.admin_db_health()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_db jsonb;
  v_conn jsonb;
  v_tables jsonb;
  v_storage jsonb;
  v_auth jsonb;
  v_sync_daily jsonb;
  v_sync_jobs jsonb;
  v_ai jsonb;
  v_cron jsonb;
  v_net jsonb := '{}'::jsonb;
  v_slow jsonb := '[]'::jsonb;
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

  -- Genel veritabanı istatistikleri
  select jsonb_build_object(
    'size_bytes', pg_database_size(current_database()),
    'version', current_setting('server_version'),
    'started_at', pg_postmaster_start_time(),
    'stats_reset', d.stats_reset,
    'xact_commit', d.xact_commit,
    'xact_rollback', d.xact_rollback,
    'blks_read', d.blks_read,
    'blks_hit', d.blks_hit,
    'cache_hit_ratio', case when (d.blks_hit + d.blks_read) > 0
      then round(d.blks_hit::numeric * 100 / (d.blks_hit + d.blks_read), 2) else null end,
    'tup_returned', d.tup_returned,
    'tup_fetched', d.tup_fetched,
    'tup_inserted', d.tup_inserted,
    'tup_updated', d.tup_updated,
    'tup_deleted', d.tup_deleted,
    'deadlocks', d.deadlocks,
    'temp_bytes', d.temp_bytes,
    'index_hit_ratio', (
      select case when sum(idx_blks_hit + idx_blks_read) > 0
        then round(sum(idx_blks_hit)::numeric * 100 / sum(idx_blks_hit + idx_blks_read), 2) else null end
      from pg_catalog.pg_statio_user_indexes
    )
  ) into v_db
  from pg_catalog.pg_stat_database d
  where d.datname = current_database();

  -- Bağlantılar
  select jsonb_build_object(
    'max', current_setting('max_connections')::int,
    'total', count(*),
    'active', count(*) filter (where state = 'active'),
    'idle', count(*) filter (where state = 'idle'),
    'idle_in_tx', count(*) filter (where state like 'idle in transaction%' and now() - state_change > interval '30 seconds'),
    'by_role', coalesce((
      select jsonb_agg(jsonb_build_object('role', r.usename, 'count', r.c) order by r.c desc)
      from (
        select coalesce(usename::text, 'sistem') as usename, count(*) as c
        from pg_catalog.pg_stat_activity
        group by 1
      ) r
    ), '[]'::jsonb)
  ) into v_conn
  from pg_catalog.pg_stat_activity;

  -- Tablolar (public şeması)
  select coalesce(jsonb_agg(t order by (t->>'total_bytes')::bigint desc), '[]'::jsonb) into v_tables
  from (
    select jsonb_build_object(
      'name', s.relname,
      'rows', s.n_live_tup,
      'dead_rows', s.n_dead_tup,
      'total_bytes', pg_total_relation_size(s.relid),
      'table_bytes', pg_relation_size(s.relid),
      'index_bytes', pg_indexes_size(s.relid),
      'seq_scan', s.seq_scan,
      'idx_scan', coalesce(s.idx_scan, 0),
      'inserts', s.n_tup_ins,
      'updates', s.n_tup_upd,
      'deletes', s.n_tup_del,
      'last_vacuum', greatest(s.last_vacuum, s.last_autovacuum),
      'last_analyze', greatest(s.last_analyze, s.last_autoanalyze)
    ) as t
    from pg_catalog.pg_stat_user_tables s
    where s.schemaname = 'public'
  ) x;

  -- Storage
  select jsonb_build_object(
    'buckets', (select count(*) from storage.buckets),
    'objects', count(*),
    'bytes', coalesce(sum((metadata->>'size')::bigint), 0)
  ) into v_storage
  from storage.objects;

  -- Auth
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'signins_24h', (select count(*) from auth.users where last_sign_in_at > now() - interval '24 hours'),
    'signins_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'signins_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'new_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'sessions', (select count(*) from auth.sessions),
    'refresh_tokens_24h', (select count(*) from auth.refresh_tokens where created_at > now() - interval '24 hours')
  ) into v_auth;

  -- Senkron trafiği (14 gün, günlük)
  select coalesce(jsonb_agg(jsonb_build_object('day', g.day, 'ok', coalesce(s.ok, 0), 'skip', coalesce(s.skip, 0), 'err', coalesce(s.err, 0)) order by g.day), '[]'::jsonb)
  into v_sync_daily
  from (
    select generate_series((now() at time zone 'Europe/Istanbul')::date - 13, (now() at time zone 'Europe/Istanbul')::date, interval '1 day')::date as day
  ) g
  left join (
    select (created_at at time zone 'Europe/Istanbul')::date as day,
           count(*) filter (where coalesce(status, '') !~* '(error|fail)' and coalesce(status, '') !~* '^skip') as ok,
           count(*) filter (where coalesce(status, '') ~* '^skip') as skip,
           count(*) filter (where coalesce(status, '') ~* '(error|fail)') as err
    from public.sync_logs
    where created_at > now() - interval '15 days'
    group by 1
  ) s on s.day = g.day;

  -- İş tipine göre son 24 saat
  select coalesce(jsonb_agg(jsonb_build_object('job', j.job_type, 'total', j.total, 'err', j.err, 'skip', j.skip, 'last_at', j.last_at) order by j.total desc), '[]'::jsonb)
  into v_sync_jobs
  from (
    select coalesce(job_type, 'bilinmiyor') as job_type,
           count(*) as total,
           count(*) filter (where coalesce(status, '') ~* '(error|fail)') as err,
           count(*) filter (where coalesce(status, '') ~* '^skip') as skip,
           max(created_at) as last_at
    from public.sync_logs
    where created_at > now() - interval '24 hours'
    group by 1
  ) j;

  -- AI istek kotası kullanımı
  select jsonb_build_object(
    'today', coalesce((select sum(req_count) from public.ai_rate_limits where window_date = (now() at time zone 'Europe/Istanbul')::date), 0),
    'last_7d', coalesce((select sum(req_count) from public.ai_rate_limits where window_date > (now() at time zone 'Europe/Istanbul')::date - 7), 0),
    'by_action', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'count', a.c) order by a.c desc)
      from (
        select action, sum(req_count) as c from public.ai_rate_limits
        where window_date > (now() at time zone 'Europe/Istanbul')::date - 7
        group by action
      ) a
    ), '[]'::jsonb)
  ) into v_ai;

  -- Zamanlayıcılar (salt okunur)
  select coalesce(jsonb_agg(jsonb_build_object(
    'jobid', j.jobid,
    'name', j.jobname,
    'schedule', j.schedule,
    'active', j.active,
    'last_status', lr.status,
    'last_start', lr.start_time,
    'last_ms', case when lr.end_time is not null then round(extract(epoch from (lr.end_time - lr.start_time)) * 1000) else null end,
    'runs_24h', coalesce(st.runs, 0),
    'fails_24h', coalesce(st.fails, 0)
  ) order by j.jobid), '[]'::jsonb)
  into v_cron
  from cron.job j
  left join lateral (
    select r.status, r.start_time, r.end_time
    from cron.job_run_details r
    where r.jobid = j.jobid
    order by r.start_time desc
    limit 1
  ) lr on true
  left join lateral (
    select count(*) as runs, count(*) filter (where r.status = 'failed') as fails
    from cron.job_run_details r
    where r.jobid = j.jobid and r.start_time > now() - interval '24 hours'
  ) st on true;

  -- pg_net HTTP yanıtları (Edge Function çağrı trafiği, saklama süresi ~6 saat)
  begin
    select jsonb_build_object(
      'total', count(*),
      'ok', count(*) filter (where status_code between 200 and 299),
      'client_err', count(*) filter (where status_code between 400 and 499),
      'server_err', count(*) filter (where status_code >= 500),
      'timeouts', count(*) filter (where timed_out is true or error_msg is not null),
      'oldest', min(created)
    ) into v_net
    from net._http_response;
  exception when others then
    v_net := '{}'::jsonb;
  end;

  -- En maliyetli sorgular (pg_stat_statements)
  begin
    select coalesce(jsonb_agg(q order by (q->>'total_ms')::numeric desc), '[]'::jsonb) into v_slow
    from (
      select jsonb_build_object(
        'query', left(regexp_replace(s.query, '\s+', ' ', 'g'), 160),
        'calls', s.calls,
        'total_ms', round(s.total_exec_time::numeric, 1),
        'mean_ms', round(s.mean_exec_time::numeric, 2),
        'rows', s.rows
      ) as q
      from extensions.pg_stat_statements s
      join pg_catalog.pg_roles r on r.oid = s.userid
      where r.rolname in ('authenticator', 'authenticated', 'anon', 'service_role', 'postgres')
        and s.query not ilike '%pg_stat_statements%'
        and s.query not ilike '%admin_db_health%'
      order by s.total_exec_time desc
      limit 6
    ) z;
  exception when others then
    v_slow := '[]'::jsonb;
  end;

  return jsonb_build_object(
    'generated_at', now(),
    'database', v_db,
    'connections', v_conn,
    'tables', v_tables,
    'storage', v_storage,
    'auth', v_auth,
    'sync_daily', v_sync_daily,
    'sync_jobs_24h', v_sync_jobs,
    'ai_usage', v_ai,
    'cron', v_cron,
    'net', v_net,
    'slow_queries', v_slow
  );
end;
$$;

revoke all on function public.admin_db_health() from public;
revoke all on function public.admin_db_health() from anon;
grant execute on function public.admin_db_health() to authenticated, service_role;

comment on function public.admin_db_health() is 'Yönetim paneli DB sağlık özeti (yalnızca yönetici).';
