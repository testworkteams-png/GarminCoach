-- v206 — YZ kullanım ölçümü sadeleştirme (kullanıcı kararı 2026-12-09).
-- (1) Fiyatlandırma iptal: ai_model_prices, maliyet tetikleyicisi, fiyat RPC'leri ve ai_usage_events.cost_usd kaldırılır.
--     Yönetim paneli → Yapay Zekâ yalnız kullanımı gösterir (istek, token, kullanıcı / özellik / model / paket, hata).
-- (2) Büyüme sınırı: ham olaylar ~90 gün tutulur; daha eskisi ai_usage_daily'ye (gün × kullanıcı × özellik × model ×
--     paket) katlanıp silinir — public.ai_usage_rollup(90), günlük pg_cron işi ayrı migrasyonda (kullanıcı onayıyla).
--     Panel ham + özet satırlarını birlikte okur; böylece 90 günden uzun aralıklar da çizilir.

drop trigger if exists trg_ai_usage_set_cost on public.ai_usage_events;
drop function if exists public.ai_usage_set_cost();
drop function if exists public.admin_upsert_ai_price(text, text, numeric, numeric, text);
drop function if exists public.admin_delete_ai_price(text);
drop table if exists public.ai_model_prices;
alter table public.ai_usage_events drop column if exists cost_usd;

create table if not exists public.ai_usage_daily (
  day date not null,
  user_id uuid not null default '00000000-0000-0000-0000-000000000000'::uuid, -- nil = kullanıcısız çağrı
  feature text not null,
  provider text not null,
  model text not null default '',
  is_personal boolean not null default false,
  plan_tier text not null default '',
  requests integer not null default 0,
  ok_count integer not null default 0,
  errors integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  latency_sum_ms bigint not null default 0,
  latency_n integer not null default 0,
  primary key (day, user_id, feature, provider, model, is_personal, plan_tier)
);
create index if not exists ai_usage_daily_day_idx on public.ai_usage_daily (day desc);
alter table public.ai_usage_daily enable row level security;
revoke all on table public.ai_usage_daily from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_usage_daily to service_role;

-- Ham olayları (İstanbul gününe göre) p_keep_days günden eskiyse özete katlar ve siler. Tekrar çalıştırmak güvenli.
-- SECURITY INVOKER: yalnız service_role ve sahip (pg_cron = postgres) çalıştırabilir.
create or replace function public.ai_usage_rollup(p_keep_days integer default 90)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_keep integer := least(greatest(coalesce(p_keep_days, 90), 7), 3650);
  v_cutoff timestamptz := (((now() at time zone 'Europe/Istanbul')::date - v_keep)::timestamp at time zone 'Europe/Istanbul');
  v_folded integer := 0;
  v_deleted integer := 0;
begin
  with src as (
    select (e.created_at at time zone 'Europe/Istanbul')::date as day,
           coalesce(e.user_id, '00000000-0000-0000-0000-000000000000'::uuid) as user_id,
           e.feature, e.provider, coalesce(e.model, '') as model, e.is_personal, coalesce(e.plan_tier, '') as plan_tier,
           count(*)::int as requests,
           (count(*) filter (where e.ok))::int as ok_count,
           (count(*) filter (where not e.ok))::int as errors,
           coalesce(sum(e.input_tokens), 0)::bigint as input_tokens,
           coalesce(sum(e.output_tokens), 0)::bigint as output_tokens,
           coalesce(sum(e.latency_ms) filter (where e.ok), 0)::bigint as latency_sum_ms,
           (count(e.latency_ms) filter (where e.ok))::int as latency_n
      from public.ai_usage_events e
     where e.created_at < v_cutoff
     group by 1, 2, 3, 4, 5, 6, 7
  )
  insert into public.ai_usage_daily as d
  select * from src
  on conflict (day, user_id, feature, provider, model, is_personal, plan_tier) do update
     set requests = d.requests + excluded.requests,
         ok_count = d.ok_count + excluded.ok_count,
         errors = d.errors + excluded.errors,
         input_tokens = d.input_tokens + excluded.input_tokens,
         output_tokens = d.output_tokens + excluded.output_tokens,
         latency_sum_ms = d.latency_sum_ms + excluded.latency_sum_ms,
         latency_n = d.latency_n + excluded.latency_n;
  get diagnostics v_folded = row_count;
  delete from public.ai_usage_events where created_at < v_cutoff;
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('cutoff', v_cutoff, 'daily_rows', v_folded, 'events_deleted', v_deleted);
end;
$$;
revoke all on function public.ai_usage_rollup(integer) from public, anon, authenticated;
grant execute on function public.ai_usage_rollup(integer) to service_role;

-- Yönetici paneli → "Yapay Zekâ" sekmesi: yalnız kullanım (maliyet yok). Kaynak = ham olaylar ∪ günlük özet.
drop function if exists public.admin_ai_usage_dashboard(integer);
create or replace function public.admin_ai_usage_dashboard(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 730);
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_from_day date;
  v_from timestamptz;
  v jsonb;
begin
  if not public.is_admin_caller() then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;
  v_from_day := v_today - (v_days - 1);
  v_from := (v_from_day::timestamp at time zone 'Europe/Istanbul');

  with ev as (
    select (e.created_at at time zone 'Europe/Istanbul')::date as d, e.created_at as last_at,
           e.user_id, e.feature, e.provider, e.model, e.is_personal, e.plan_tier,
           1 as requests, (case when e.ok then 1 else 0 end) as oks, (case when e.ok then 0 else 1 end) as errs,
           e.input_tokens::bigint as input_tokens, e.output_tokens::bigint as output_tokens,
           (case when e.ok then coalesce(e.latency_ms, 0) else 0 end)::bigint as lat_sum,
           (case when e.ok and e.latency_ms is not null then 1 else 0 end) as lat_n
      from public.ai_usage_events e
     where e.created_at >= v_from
    union all
    select a.day, (a.day::timestamp at time zone 'Europe/Istanbul'),
           nullif(a.user_id, '00000000-0000-0000-0000-000000000000'::uuid), a.feature, a.provider,
           nullif(a.model, ''), a.is_personal, nullif(a.plan_tier, ''),
           a.requests, a.ok_count, a.errors, a.input_tokens, a.output_tokens, a.latency_sum_ms, a.latency_n
      from public.ai_usage_daily a
     where a.day >= v_from_day
  ),
  tot as (
    select jsonb_build_object(
      'requests', coalesce(sum(requests), 0),
      'ok', coalesce(sum(oks), 0),
      'errors', coalesce(sum(errs), 0),
      'input_tokens', coalesce(sum(input_tokens), 0),
      'output_tokens', coalesce(sum(output_tokens), 0),
      'pool_requests', coalesce(sum(requests) filter (where not is_personal), 0),
      'personal_requests', coalesce(sum(requests) filter (where is_personal), 0),
      'users', count(distinct user_id),
      'avg_latency_ms', coalesce(round(sum(lat_sum)::numeric / nullif(sum(lat_n), 0)), 0),
      'today_requests', coalesce(sum(requests) filter (where d = v_today), 0),
      'last7_requests', coalesce(sum(requests) filter (where d > v_today - 7), 0),
      'today_tokens', coalesce(sum(input_tokens + output_tokens) filter (where d = v_today), 0),
      'last7_tokens', coalesce(sum(input_tokens + output_tokens) filter (where d > v_today - 7), 0)
    ) as j from ev
  ),
  by_model as (
    select coalesce(jsonb_agg(x order by x.requests desc), '[]'::jsonb) as j from (
      select coalesce(model, '—') as model, provider, is_personal,
             sum(requests) as requests, sum(errs) as errors,
             sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens,
             coalesce(round(sum(lat_sum)::numeric / nullif(sum(lat_n), 0)), 0) as avg_latency_ms
        from ev group by 1, 2, 3
    ) x
  ),
  by_feature as (
    select coalesce(jsonb_agg(x order by x.requests desc), '[]'::jsonb) as j from (
      select feature, sum(requests) as requests, sum(errs) as errors,
             count(distinct user_id) as users,
             sum(input_tokens + output_tokens) as tokens
        from ev group by 1
    ) x
  ),
  daily as (
    select coalesce(jsonb_agg(x order by x.d, x.model), '[]'::jsonb) as j from (
      select d, coalesce(model, '—') as model, sum(requests) as requests,
             sum(input_tokens + output_tokens) as tokens, sum(errs) as errors
        from ev group by 1, 2
    ) x
  ),
  top_users as (
    select coalesce(jsonb_agg(x order by x.requests desc), '[]'::jsonb) as j from (
      select ev.user_id, max(s.display_name) as display_name,
             (array_agg(ev.plan_tier order by ev.last_at desc))[1] as plan_tier,
             bool_or(ev.is_personal) as uses_personal,
             sum(ev.requests) as requests, sum(ev.errs) as errors,
             sum(ev.input_tokens + ev.output_tokens) as tokens
        from ev left join public.athlete_settings s on s.user_id = ev.user_id
       where ev.user_id is not null
       group by ev.user_id
       order by 5 desc
       limit 10
    ) x
  ),
  by_tier as (
    select coalesce(jsonb_agg(x order by x.plan_tier), '[]'::jsonb) as j from (
      select coalesce(plan_tier, '—') as plan_tier, count(distinct user_id) as users, sum(requests) as requests,
             sum(input_tokens + output_tokens) as tokens
        from ev group by 1
    ) x
  ),
  errs as (
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) as j from (
      select e.created_at, e.feature, e.provider, e.model, e.is_personal, e.error_code, e.http_status,
             e.user_id, s.display_name
        from public.ai_usage_events e left join public.athlete_settings s on s.user_id = e.user_id
       where not e.ok and e.created_at >= v_from
       order by e.created_at desc
       limit 25
    ) x
  ),
  err_codes as (
    select coalesce(jsonb_object_agg(error_code, n), '{}'::jsonb) as j from (
      select coalesce(e.error_code, 'UNKNOWN') as error_code, count(*) as n
        from public.ai_usage_events e where not e.ok and e.created_at >= v_from group by 1
    ) x
  )
  select jsonb_build_object(
    'days', v_days,
    'from', v_from_day,
    'to', v_today,
    'tracking_since', least((select min(created_at) from public.ai_usage_events),
                            (select (min(day)::timestamp at time zone 'Europe/Istanbul') from public.ai_usage_daily)),
    'raw_since', (select min(created_at) from public.ai_usage_events),
    'raw_rows', (select count(*) from public.ai_usage_events),
    'daily_rows', (select count(*) from public.ai_usage_daily),
    'totals', tot.j,
    'by_model', by_model.j,
    'by_feature', by_feature.j,
    'daily', daily.j,
    'top_users', top_users.j,
    'by_tier', by_tier.j,
    'errors', errs.j,
    'error_codes', err_codes.j
  ) into v
  from tot, by_model, by_feature, daily, top_users, by_tier, errs, err_codes;
  return v;
end;
$$;
revoke all on function public.admin_ai_usage_dashboard(integer) from public, anon;
grant execute on function public.admin_ai_usage_dashboard(integer) to authenticated, service_role;
