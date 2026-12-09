-- v200 — YZ kullanım ölçümü: her sağlayıcı çağrısı için tek satır (istem/yanıt metni TUTULMAZ).
-- Kayıt `_shared/ai-client.ts` → callAiJson içinden service_role ile atılır; maliyet, eklenirken
-- ai_model_prices tablosundaki (en uzun önek eşleşmesi) fiyatla hesaplanıp satıra yazılır (geçmiş fiyat korunur).

create table if not exists public.ai_usage_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  feature text not null default 'unknown',
  provider text not null,
  model text,
  is_personal boolean not null default false,
  plan_tier text,
  ok boolean not null,
  error_code text,
  http_status integer,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  attempts smallint not null default 1,
  latency_ms integer,
  cost_usd numeric(14, 8) not null default 0
);
create index if not exists ai_usage_events_created_idx on public.ai_usage_events (created_at desc);
create index if not exists ai_usage_events_user_created_idx on public.ai_usage_events (user_id, created_at desc);
alter table public.ai_usage_events enable row level security;
revoke all on table public.ai_usage_events from public, anon, authenticated;
grant select, insert, delete on table public.ai_usage_events to service_role;
grant usage, select on sequence public.ai_usage_events_id_seq to service_role;

create table if not exists public.ai_model_prices (
  model_pattern text primary key,
  provider text not null,
  input_per_mtok numeric(10, 4) not null default 0,
  output_per_mtok numeric(10, 4) not null default 0,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.ai_model_prices enable row level security;
revoke all on table public.ai_model_prices from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_model_prices to service_role;

-- Başlangıç fiyatları (USD / 1M token). Gemini 3.x fiyatları kaynaklarda çelişkili: yönetim panelinden doğrulanmalı.
insert into public.ai_model_prices (model_pattern, provider, input_per_mtok, output_per_mtok, note) values
  ('gemini-3.8-flash', 'gemini', 0.75, 3.75, 'Tahmini — ai.google.dev/gemini-api/docs/pricing ile doğrula'),
  ('gemini-3.6-flash', 'gemini', 0.90, 5.40, 'Tahmini — ai.google.dev/gemini-api/docs/pricing ile doğrula'),
  ('gemini-3.5-flash-lite', 'gemini', 0.15, 1.25, 'Tahmini — ai.google.dev/gemini-api/docs/pricing ile doğrula'),
  ('gemini-3.5-flash', 'gemini', 0.50, 3.00, 'Tahmini — ai.google.dev/gemini-api/docs/pricing ile doğrula'),
  ('gemini', 'gemini', 0.50, 3.00, 'Gemini varsayılan (eşleşmeyen modeller)'),
  ('gpt-4o-mini', 'openai', 0.15, 0.60, null),
  ('gpt', 'openai', 2.50, 10.00, 'OpenAI varsayılan (eşleşmeyen modeller)'),
  ('claude-haiku-4-5', 'anthropic', 1.00, 5.00, null),
  ('claude-sonnet-4', 'anthropic', 3.00, 15.00, 'Sonnet 4 / 4.5'),
  ('claude', 'anthropic', 3.00, 15.00, 'Anthropic varsayılan (eşleşmeyen modeller)')
on conflict (model_pattern) do nothing;

create or replace function public.ai_usage_set_cost()
returns trigger
language plpgsql
set search_path = ''
as $$
declare p record;
begin
  if new.model is not null and (coalesce(new.input_tokens, 0) > 0 or coalesce(new.output_tokens, 0) > 0) then
    select m.input_per_mtok, m.output_per_mtok into p
      from public.ai_model_prices m
     where lower(new.model) like lower(m.model_pattern) || '%'
     order by length(m.model_pattern) desc
     limit 1;
    if found then
      new.cost_usd := (coalesce(new.input_tokens, 0) * p.input_per_mtok
                     + coalesce(new.output_tokens, 0) * p.output_per_mtok) / 1000000.0;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_ai_usage_set_cost on public.ai_usage_events;
create trigger trg_ai_usage_set_cost
  before insert on public.ai_usage_events
  for each row execute function public.ai_usage_set_cost();

-- Yönetici paneli → "Yapay Zekâ" sekmesi tek çağrıda tüm özetleri alır.
create or replace function public.admin_ai_usage_dashboard(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_from timestamptz;
  v jsonb;
begin
  if not public.is_admin_caller() then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;
  v_from := ((v_today - (v_days - 1))::timestamp at time zone 'Europe/Istanbul');

  with ev as (
    select e.*, (e.created_at at time zone 'Europe/Istanbul')::date as d
      from public.ai_usage_events e
     where e.created_at >= v_from
  ),
  tot as (
    select jsonb_build_object(
      'requests', count(*),
      'ok', count(*) filter (where ok),
      'errors', count(*) filter (where not ok),
      'input_tokens', coalesce(sum(input_tokens), 0),
      'output_tokens', coalesce(sum(output_tokens), 0),
      'cost_usd', coalesce(sum(cost_usd), 0),
      'pool_cost_usd', coalesce(sum(cost_usd) filter (where not is_personal), 0),
      'personal_cost_usd', coalesce(sum(cost_usd) filter (where is_personal), 0),
      'pool_requests', count(*) filter (where not is_personal),
      'personal_requests', count(*) filter (where is_personal),
      'users', count(distinct user_id),
      'avg_latency_ms', coalesce(round(avg(latency_ms) filter (where ok)), 0),
      'today_requests', count(*) filter (where d = v_today),
      'today_cost_usd', coalesce(sum(cost_usd) filter (where d = v_today), 0),
      'last7_requests', count(*) filter (where d > v_today - 7),
      'last7_cost_usd', coalesce(sum(cost_usd) filter (where d > v_today - 7), 0)
    ) as j from ev
  ),
  by_model as (
    select coalesce(jsonb_agg(x order by x.cost_usd desc, x.requests desc), '[]'::jsonb) as j from (
      select coalesce(model, '—') as model, provider, is_personal,
             count(*) as requests, count(*) filter (where not ok) as errors,
             coalesce(sum(input_tokens), 0) as input_tokens, coalesce(sum(output_tokens), 0) as output_tokens,
             coalesce(sum(cost_usd), 0) as cost_usd,
             coalesce(round(avg(latency_ms) filter (where ok)), 0) as avg_latency_ms
        from ev group by 1, 2, 3
    ) x
  ),
  by_feature as (
    select coalesce(jsonb_agg(x order by x.cost_usd desc, x.requests desc), '[]'::jsonb) as j from (
      select feature, count(*) as requests, count(*) filter (where not ok) as errors,
             count(distinct user_id) as users,
             coalesce(sum(input_tokens + output_tokens), 0) as tokens,
             coalesce(sum(cost_usd), 0) as cost_usd
        from ev group by 1
    ) x
  ),
  daily as (
    select coalesce(jsonb_agg(x order by x.d, x.model), '[]'::jsonb) as j from (
      select d, coalesce(model, '—') as model, count(*) as requests,
             coalesce(sum(input_tokens + output_tokens), 0) as tokens,
             coalesce(sum(cost_usd), 0) as cost_usd
        from ev group by 1, 2
    ) x
  ),
  top_users as (
    select coalesce(jsonb_agg(x order by x.cost_usd desc, x.requests desc), '[]'::jsonb) as j from (
      select ev.user_id, max(s.display_name) as display_name,
             (array_agg(ev.plan_tier order by ev.created_at desc))[1] as plan_tier,
             bool_or(ev.is_personal) as uses_personal,
             count(*) as requests, count(*) filter (where not ev.ok) as errors,
             coalesce(sum(ev.input_tokens + ev.output_tokens), 0) as tokens,
             coalesce(sum(ev.cost_usd), 0) as cost_usd,
             coalesce(sum(ev.cost_usd) filter (where not ev.is_personal), 0) as pool_cost_usd
        from ev left join public.athlete_settings s on s.user_id = ev.user_id
       where ev.user_id is not null
       group by ev.user_id
       order by 8 desc, 5 desc
       limit 10
    ) x
  ),
  by_tier as (
    select coalesce(jsonb_agg(x order by x.plan_tier), '[]'::jsonb) as j from (
      select coalesce(plan_tier, '—') as plan_tier, count(distinct user_id) as users, count(*) as requests,
             coalesce(sum(cost_usd) filter (where not is_personal), 0) as pool_cost_usd
        from ev group by 1
    ) x
  ),
  errs as (
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) as j from (
      select ev.created_at, ev.feature, ev.provider, ev.model, ev.is_personal, ev.error_code, ev.http_status,
             ev.user_id, s.display_name
        from ev left join public.athlete_settings s on s.user_id = ev.user_id
       where not ev.ok
       order by ev.created_at desc
       limit 25
    ) x
  ),
  err_codes as (
    select coalesce(jsonb_object_agg(error_code, n), '{}'::jsonb) as j from (
      select coalesce(error_code, 'UNKNOWN') as error_code, count(*) as n from ev where not ok group by 1
    ) x
  ),
  prices as (
    select coalesce(jsonb_agg(to_jsonb(m) order by m.provider, m.model_pattern), '[]'::jsonb) as j
      from public.ai_model_prices m
  )
  select jsonb_build_object(
    'days', v_days,
    'from', v_today - (v_days - 1),
    'to', v_today,
    'tracking_since', (select min(created_at) from public.ai_usage_events),
    'totals', tot.j,
    'by_model', by_model.j,
    'by_feature', by_feature.j,
    'daily', daily.j,
    'top_users', top_users.j,
    'by_tier', by_tier.j,
    'errors', errs.j,
    'error_codes', err_codes.j,
    'prices', prices.j
  ) into v
  from tot, by_model, by_feature, daily, top_users, by_tier, errs, err_codes, prices;
  return v;
end;
$$;
revoke all on function public.admin_ai_usage_dashboard(integer) from public, anon;
grant execute on function public.admin_ai_usage_dashboard(integer) to authenticated, service_role;

create or replace function public.admin_upsert_ai_price(
  p_model_pattern text, p_provider text, p_input numeric, p_output numeric, p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_caller() then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;
  if p_model_pattern is null or p_model_pattern !~ '^[a-zA-Z0-9._:/-]{2,80}$' then
    raise exception 'Geçersiz model adı.' using errcode = '22023';
  end if;
  if p_provider not in ('gemini', 'openai', 'anthropic') then
    raise exception 'Geçersiz sağlayıcı.' using errcode = '22023';
  end if;
  if p_input is null or p_output is null or p_input < 0 or p_output < 0 or p_input > 1000 or p_output > 1000 then
    raise exception 'Geçersiz fiyat.' using errcode = '22023';
  end if;
  insert into public.ai_model_prices (model_pattern, provider, input_per_mtok, output_per_mtok, note, updated_at)
  values (lower(p_model_pattern), p_provider, p_input, p_output, nullif(left(coalesce(p_note, ''), 200), ''), now())
  on conflict (model_pattern) do update
     set provider = excluded.provider, input_per_mtok = excluded.input_per_mtok,
         output_per_mtok = excluded.output_per_mtok, note = excluded.note, updated_at = now();
end;
$$;
revoke all on function public.admin_upsert_ai_price(text, text, numeric, numeric, text) from public, anon;
grant execute on function public.admin_upsert_ai_price(text, text, numeric, numeric, text) to authenticated, service_role;

create or replace function public.admin_delete_ai_price(p_model_pattern text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_caller() then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;
  delete from public.ai_model_prices where model_pattern = p_model_pattern;
end;
$$;
revoke all on function public.admin_delete_ai_price(text) from public, anon;
grant execute on function public.admin_delete_ai_price(text) to authenticated, service_role;
