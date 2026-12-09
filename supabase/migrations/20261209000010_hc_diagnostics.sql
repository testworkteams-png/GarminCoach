-- v192 — Health Connect bağlantı kontrolü sonucu (APK v1.0.39+ `diagnoseAsync`): veri türü başına okuma izni,
-- son 30 gündeki Health Connect kayıt sayısı ve kaydı yazan uygulamalar. Kullanıcı kendi satırına yazar (mevcut RLS);
-- yönetici `admin_hc_diagnostics()` ile tüm kullanıcıların durumunu görür.
alter table public.athlete_settings add column if not exists hc_diagnostics jsonb;

create or replace function public.admin_hc_diagnostics()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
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

  select coalesce(jsonb_agg(x order by x.at desc nulls last), '[]'::jsonb) into v
  from (
    select s.user_id,
           s.display_name,
           s.device_brand,
           s.gender,
           s.client_info_apk ->> 'apk_name' as apk_name,
           (s.hc_diagnostics ->> 'at')::bigint as at,
           s.hc_diagnostics as diag
    from public.athlete_settings s
    where s.hc_diagnostics is not null
  ) x;
  return v;
end;
$$;

revoke all on function public.admin_hc_diagnostics() from public;
revoke all on function public.admin_hc_diagnostics() from anon;
grant execute on function public.admin_hc_diagnostics() to authenticated, service_role;
