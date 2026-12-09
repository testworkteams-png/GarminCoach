-- v195 — Beta özellik bayrakları + kişisel ana sayfa düzeni.
-- feature_flags: { "<bayrak>": true } — yalnızca yönetici (RPC) ya da service_role değiştirebilir; kullanıcının kendi
--   satırını güncellemesi bu alanı değiştiremez (tetikleyici eski değeri korur). İlk bayrak: "home_layout".
-- home_layout: { v, preset, order: [bölüm], hidden: [bölüm], vitals: [metrik] } — kullanıcı kendi satırına yazar.
alter table public.athlete_settings add column if not exists feature_flags jsonb not null default '{}'::jsonb;
alter table public.athlete_settings add column if not exists home_layout jsonb;

create or replace function public.is_admin_caller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
           nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
           current_setting('request.jwt.claim.role', true),
           ''
         ) = 'service_role'
      or (select auth.uid()) = 'c4953941-0b4f-42b1-b18c-a3c8693aa32f'::uuid
      or exists (
           select 1 from public.athlete_settings a
           where a.user_id = (select auth.uid()) and a.role = 'admin' and a.is_active is not false
         );
$$;
revoke all on function public.is_admin_caller() from public, anon;
grant execute on function public.is_admin_caller() to authenticated, service_role;

-- Tetikleyici SECURITY INVOKER: current_user gerçek rolü gösterir (kullanıcının doğrudan güncellemesi = authenticated;
-- yönetici RPC'si definer olduğu için postgres; Edge Function = service_role).
create or replace function public.guard_feature_flags()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.feature_flags is distinct from old.feature_flags
     and current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not public.is_admin_caller() then
    new.feature_flags := old.feature_flags;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_feature_flags on public.athlete_settings;
create trigger trg_guard_feature_flags
  before update on public.athlete_settings
  for each row execute function public.guard_feature_flags();

create or replace function public.admin_feature_flags()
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
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', s.user_id, 'display_name', s.display_name, 'device_brand', s.device_brand,
           'feature_flags', s.feature_flags, 'has_home_layout', s.home_layout is not null)
         order by s.display_name), '[]'::jsonb)
    into v
  from public.athlete_settings s;
  return v;
end;
$$;
revoke all on function public.admin_feature_flags() from public, anon;
grant execute on function public.admin_feature_flags() to authenticated, service_role;

create or replace function public.admin_set_feature_flag(p_user_id uuid, p_flag text, p_on boolean)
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
  if p_flag is null or p_flag !~ '^[a-z0-9_]{2,40}$' then
    raise exception 'Geçersiz bayrak adı.' using errcode = '22023';
  end if;
  update public.athlete_settings
     set feature_flags = case when coalesce(p_on, false)
                              then coalesce(feature_flags, '{}'::jsonb) || jsonb_build_object(p_flag, true)
                              else coalesce(feature_flags, '{}'::jsonb) - p_flag end,
         updated_at = now()
   where user_id = p_user_id
  returning feature_flags into v;
  return coalesce(v, '{}'::jsonb);
end;
$$;
revoke all on function public.admin_set_feature_flag(uuid, text, boolean) from public, anon;
grant execute on function public.admin_set_feature_flag(uuid, text, boolean) to authenticated, service_role;
