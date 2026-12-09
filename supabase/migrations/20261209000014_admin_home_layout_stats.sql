-- v198 — Yönetici paneli: ana sayfa düzeni istatistiği (beta). Kişisel düzeni olan kullanıcılardan bölüm başına gizleyen /
-- küçülten / büyüten sayısı ve hazır düzen dağılımı. Beta bitince varsayılan ana sayfayı veriyle sadeleştirmek için.
create or replace function public.admin_home_layout_stats()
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
  with l as (
    select s.home_layout as hl
    from public.athlete_settings s
    where s.home_layout is not null and coalesce((s.feature_flags ->> 'home_layout')::boolean, false)
  )
  select jsonb_build_object(
    'flagged', (select count(*) from public.athlete_settings s where coalesce((s.feature_flags ->> 'home_layout')::boolean, false)),
    'with_layout', (select count(*) from l),
    'hidden', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
                 select h as k, count(*) as n from l, jsonb_array_elements_text(coalesce(l.hl -> 'hidden', '[]'::jsonb)) h group by h) x),
    'small', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
                 select e.key as k, count(*) as n from l, jsonb_each_text(coalesce(l.hl -> 'sizes', '{}'::jsonb)) e where e.value = 's' group by e.key) x),
    'large', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
                 select e.key as k, count(*) as n from l, jsonb_each_text(coalesce(l.hl -> 'sizes', '{}'::jsonb)) e where e.value = 'l' group by e.key) x),
    'presets', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
                 select coalesce(l.hl ->> 'preset', 'kişisel') as k, count(*) as n from l group by 1) x)
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_home_layout_stats() from public, anon;
grant execute on function public.admin_home_layout_stats() to authenticated, service_role;
