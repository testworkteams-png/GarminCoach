-- S1 (web v203) — Yönetim paneli kayıt hunisi: kayıt → uygulamaya girdi → saat bağlandı → ilk veri → profil %100.
-- Kayıt sadeleştirmesinin etkisini görmek için kullanıcılar p_cutoff'a göre iki gruba ayrılır (öncesi / sonrası).
-- "Profil %100" ölçütü onboarding.js profileCompletion ile aynıdır: doğum tarihi, cinsiyet, boy + kilo, saat modeli.
create or replace function public.admin_signup_funnel(p_cutoff timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not public.is_admin_caller() then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;
  with u as (
    select
      s.user_id,
      au.created_at as reg_at,
      (au.created_at >= p_cutoff) as is_after,
      s.last_app_open_at is not null as opened,
      coalesce(ui.connection_status = 'CONNECTED', false) as connected,
      fb.first_at,
      (s.birth_date is not null
        and s.gender in ('female', 'male', 'other')
        and s.height_cm is not null and s.weight_kg is not null
        and nullif(btrim(coalesce(s.device_model, s.weather_cache -> 'garmin_device' ->> 'name', '')), '') is not null) as profile_full,
      s.onboarding_survey is not null as surveyed
    from public.athlete_settings s
    join auth.users au on au.id = s.user_id
    left join public.user_integrations ui on ui.user_id = s.user_id
    left join lateral (
      select min(b.created_at) as first_at from public.daily_biometrics b where b.user_id = s.user_id
    ) fb on true
    where coalesce(s.role, 'user') <> 'admin'
  ),
  g as (
    select
      is_after,
      count(*) as registered,
      count(*) filter (where opened) as opened,
      count(*) filter (where connected) as connected,
      count(*) filter (where first_at is not null) as first_data,
      count(*) filter (where profile_full) as profile_full,
      count(*) filter (where surveyed) as surveyed,
      percentile_cont(0.5) within group (order by extract(epoch from (first_at - reg_at)) / 60.0)
        filter (where first_at is not null and first_at >= reg_at) as median_min_to_data
    from u
    group by is_after
  )
  select jsonb_build_object(
    'cutoff', p_cutoff,
    'before', coalesce((select to_jsonb(g) - 'is_after' from g where not is_after), '{}'::jsonb),
    'after', coalesce((select to_jsonb(g) - 'is_after' from g where is_after), '{}'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_signup_funnel(timestamptz) from public, anon;
grant execute on function public.admin_signup_funnel(timestamptz) to authenticated, service_role;
