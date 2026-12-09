-- v194 — Yönetici paneli: son N günde YZ kullanımı (ai_rate_limits) kullanıcının BUGÜNKÜ etkin paketine göre.
-- Etkin paket istemci/sunucudaki resolveEffectiveTier ile aynı: admin/owner → pro; plan_tier (süresi geçmemiş),
-- trial_ends_at > now → pro, store_tier (süresi geçmemiş). Temel satırında istek görünürse bir YZ yolu paket
-- kuralını atlıyor demektir (v194 itibarıyla merkezi kural nedeniyle 0 olmalı).
create or replace function public.admin_ai_usage_by_tier(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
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

  with tiers as (
    select s.user_id,
      case
        when s.role = 'admin' or s.user_id = 'c4953941-0b4f-42b1-b18c-a3c8693aa32f'::uuid then 'pro'
        when greatest(
          case when lower(coalesce(s.plan_tier, 'free')) in ('pro', 'plus')
                 and (s.plan_expires_at is null or s.plan_expires_at >= now())
               then case lower(s.plan_tier) when 'pro' then 2 else 1 end else 0 end,
          case when s.trial_ends_at > now() then 2 else 0 end,
          case when lower(coalesce(s.store_tier, '')) in ('pro', 'plus')
                 and (s.store_expires_at is null or s.store_expires_at > now())
               then case lower(s.store_tier) when 'pro' then 2 else 1 end else 0 end
        ) = 2 then 'pro'
        when greatest(
          case when lower(coalesce(s.plan_tier, 'free')) = 'plus'
                 and (s.plan_expires_at is null or s.plan_expires_at >= now()) then 1 else 0 end,
          case when lower(coalesce(s.store_tier, '')) = 'plus'
                 and (s.store_expires_at is null or s.store_expires_at > now()) then 1 else 0 end
        ) = 1 then 'plus'
        else 'free'
      end as tier
    from public.athlete_settings s
  ),
  usage as (
    select t.tier, r.user_id, r.action, sum(r.req_count)::bigint as n
    from public.ai_rate_limits r
    join tiers t on t.user_id = r.user_id
    where r.window_date > (now() at time zone 'Europe/Istanbul')::date - v_days
      and r.action <> 'test_ai_config'
    group by 1, 2, 3
  )
  select coalesce(jsonb_agg(x order by case x.tier when 'free' then 0 when 'plus' then 1 else 2 end), '[]'::jsonb) into v
  from (
    select t.tier,
           count(distinct t.user_id) as members,
           (select count(distinct u.user_id) from usage u where u.tier = t.tier) as ai_users,
           (select coalesce(sum(u.n), 0) from usage u where u.tier = t.tier) as requests,
           (select coalesce(jsonb_object_agg(a.action, a.n), '{}'::jsonb)
              from (select u.action, sum(u.n) as n from usage u where u.tier = t.tier group by 1 order by 2 desc limit 8) a) as actions
    from tiers t
    group by t.tier
  ) x;
  return v;
end;
$$;

revoke all on function public.admin_ai_usage_by_tier(integer) from public;
revoke all on function public.admin_ai_usage_by_tier(integer) from anon;
grant execute on function public.admin_ai_usage_by_tier(integer) to authenticated, service_role;
