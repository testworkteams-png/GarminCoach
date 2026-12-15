-- Yeni kullanıcı satırında uygulama istemcisinden beta yetkisi alınmaz.
-- Güncellemelerde mevcut guard_feature_flags ve yönetici RPC'si geçerlidir.
create or replace function public.guard_initial_fresh_beta()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user not in ('postgres','supabase_admin','service_role') then
    new.feature_flags := new.feature_flags - 'fresh_beta';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_initial_fresh_beta() from public, anon, authenticated;
drop trigger if exists trg_initial_fresh_beta on public.athlete_settings;
create trigger trg_initial_fresh_beta before insert on public.athlete_settings
for each row execute function public.guard_initial_fresh_beta();
