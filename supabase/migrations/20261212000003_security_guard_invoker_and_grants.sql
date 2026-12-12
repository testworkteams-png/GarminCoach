-- Güvenlik denetimi (2026-12-12, AUDIT_2026-12.md G-01/G-05/G-06, P-01).
--
-- G-01 (kritik): guard_athlete_settings_admin_cols() SECURITY DEFINER idi. Tanımlayıcı yetkili bir fonksiyonun
-- içinde current_user her zaman sahibi (postgres) olduğu için "current_user not in ('postgres', 'supabase_admin')"
-- koşulu hiçbir zaman doğru olmuyor ve koruma hiç çalışmıyordu: oturum açmış bir kullanıcı kendi satırında
-- role / is_active / plan / deneme / mağaza sütunlarını değiştirebiliyordu. Kök çözüm: tetikleyici çağıranın
-- kimliğiyle (SECURITY INVOKER) çalışır. Sunucu tarafı yazarlar korunur:
--   * Edge Function'lar (service_role anahtarı) → current_user = service_role,
--   * SECURITY DEFINER fonksiyonlar (refresh_store_plan, admin_set_feature_flag, sync_profile_weight_from_scale)
--     ve pg_cron / SQL düzenleyici → current_user = postgres.
-- Eski request.jwt.claim.role (PostgREST'in artık ayarlamadığı tekil GUC) yerine request.jwt.claims JSON'u okunur.
create or replace function public.guard_athlete_settings_admin_cols()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' then
    new.role := old.role;
    new.is_active := old.is_active;
    new.plan_tier := old.plan_tier;
    new.plan_expires_at := old.plan_expires_at;
    new.trial_started_at := old.trial_started_at;
    new.trial_ends_at := old.trial_ends_at;
    new.store_tier := old.store_tier;
    new.store_expires_at := old.store_expires_at;
    new.store_source := old.store_source;
    new.store_product_id := old.store_product_id;
    new.store_will_renew := old.store_will_renew;
  end if;
  return new;
end;
$$;

-- G-05: Tetikleyici fonksiyonları REST üzerinden çağrılabilir listede durmasın (tetikleyici olarak çalışmaları
-- EXECUTE yetkisi gerektirmez).
revoke all on function public.guard_athlete_settings_admin_cols() from public, anon, authenticated;
revoke all on function public.guard_feature_flags() from public, anon, authenticated;
revoke all on function public.sync_profile_weight_from_scale() from public, anon, authenticated;

-- G-06: anon / authenticated rollerinde gereksiz TRUNCATE / REFERENCES / TRIGGER / MAINTAIN yetkileri
-- (TRUNCATE RLS'e tabi değildir). Kök neden: postgres rolünün public şeması varsayılan yetkileri (Dxtm).
-- service_role'a dokunulmaz.
revoke truncate, references, trigger, maintain on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;

-- P-01: device_daily_metrics RLS politikası auth.uid()'i her satırda yeniden değerlendiriyordu (auth_rls_initplan).
drop policy if exists device_daily_metrics_select_own on public.device_daily_metrics;
create policy device_daily_metrics_select_own on public.device_daily_metrics
  for select to authenticated using (user_id = (select auth.uid()));
