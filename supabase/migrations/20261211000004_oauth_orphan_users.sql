-- web v246 / engine v106 — Google ile giriş: davet kodu girilmeden bırakılan hesaplar.
-- Profili (athlete_settings) olmayan, şifre (email) kimliği olmayan ve p_days günden eski auth kullanıcıları.
-- Yalnız sunucu (service_role) çağırır; motorun günlük purgeDeletedAccounts eylemi bu hesapları siler.
create or replace function public.oauth_orphan_users(p_days int default 7)
returns table (user_id uuid)
language sql
security definer
set search_path = public, auth
stable
as $$
  select u.id
  from auth.users u
  where u.created_at < now() - make_interval(days => greatest(coalesce(p_days, 7), 1))
    and not exists (select 1 from public.athlete_settings s where s.user_id = u.id)
    and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');
$$;

revoke all on function public.oauth_orphan_users(int) from public, anon, authenticated;
grant execute on function public.oauth_orphan_users(int) to service_role;
