-- v191 — Ölçüm kaynağı (cihaz) kataloğu: Health Connect kaynak paketi ya da ekran görüntüsü uygulaması → marka + cihaz türü.
-- Uygulama mantığı (grafik, bulgular, doktor raporu) markaya değil cihaz türüne göre çalışır; yeni marka eklemek sürüm gerektirmez.
-- Eşleşme: origin_app (küçük harf) içinde match_key geçiyorsa; birden çok eşleşmede en uzun anahtar kazanır.
create table if not exists public.device_source_catalog (
  match_key text primary key check (match_key = lower(match_key) and length(match_key) between 3 and 80),
  brand text not null check (length(brand) between 1 and 60),
  device_type text not null check (device_type in ('cuff', 'wrist', 'watch', 'manual', 'other')),
  data_kinds text[] not null default '{bp}',
  writes_hc boolean not null default true,
  hc_hint text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.device_source_catalog enable row level security;

drop policy if exists device_source_catalog_read on public.device_source_catalog;
create policy device_source_catalog_read on public.device_source_catalog
  for select to authenticated using (true);

grant select on public.device_source_catalog to authenticated;
grant select, insert, update, delete on public.device_source_catalog to service_role;

insert into public.device_source_catalog (match_key, brand, device_type, writes_hc, hc_hint) values
  ('omron', 'OMRON', 'cuff', true, 'OMRON connect uygulamasının ayarlarından Health Connect bağlantısını aç ve tansiyon paylaşımına izin ver.'),
  ('withings', 'Withings', 'cuff', true, 'Withings uygulamasının ayarlarından Health Connect bağlantısını aç ve tansiyon paylaşımına izin ver.'),
  ('beurer', 'Beurer', 'cuff', true, 'Beurer HealthManager Pro ayarlarından Health Connect bağlantısını aç.'),
  ('ihealth', 'iHealth', 'cuff', true, 'iHealth uygulamasının ayarlarından Health Connect bağlantısını aç.'),
  ('qardio', 'Qardio', 'cuff', true, 'Qardio uygulamasının ayarlarından Health Connect bağlantısını aç.'),
  ('microlife', 'Microlife', 'cuff', true, 'Microlife uygulamasının ayarlarından Health Connect bağlantısını aç.'),
  ('aandd', 'A&D Medical', 'cuff', true, 'A&D Connect uygulamasının ayarlarından Health Connect bağlantısını aç.'),
  ('samsung.health.monitor', 'Galaxy Watch', 'watch', false, 'Samsung Health Monitor tansiyonu Health Connect''e aktarmaz; ölçüm listesinin ekran görüntüsünü yükle.'),
  ('shealth', 'Galaxy Watch', 'watch', true, null),
  ('samsung', 'Galaxy Watch', 'watch', true, null),
  ('huawei', 'Huawei', 'watch', false, 'Huawei Sağlık Health Connect''e yazmaz; ölçüm listesinin ekran görüntüsünü yükle.'),
  ('google.android.apps.healthdata', 'Health Connect (elle)', 'manual', true, null),
  ('google.android.apps.fitness', 'Google Fit', 'other', true, null),
  ('fitbit', 'Fitbit', 'other', true, null)
on conflict (match_key) do nothing;

-- Yönetici: katalogda karşılığı olmayan tansiyon kaynakları (paket / ekran görüntüsü uygulaması).
create or replace function public.admin_unknown_device_sources()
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

  select coalesce(jsonb_agg(x order by x.last_at desc), '[]'::jsonb) into v
  from (
    select b.origin_app,
           count(*)::int as n,
           count(distinct b.user_id)::int as users,
           max(b.measured_at) as last_at,
           (array_agg(distinct b.measurement_location) filter (where b.measurement_location is not null))[1] as location
    from public.blood_pressure_logs b
    where b.origin_app is not null
      and not exists (
        select 1 from public.device_source_catalog c
        where c.is_active and position(c.match_key in lower(b.origin_app)) > 0
      )
    group by b.origin_app
  ) x;
  return v;
end;
$$;

-- Yönetici: katalog satırı ekle / güncelle.
create or replace function public.admin_upsert_device_source(
  p_match_key text,
  p_brand text,
  p_device_type text,
  p_writes_hc boolean default true,
  p_hc_hint text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := lower(btrim(coalesce(p_match_key, '')));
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

  insert into public.device_source_catalog (match_key, brand, device_type, writes_hc, hc_hint, is_active, updated_at)
  values (v_key, btrim(p_brand), p_device_type, coalesce(p_writes_hc, true), nullif(btrim(coalesce(p_hc_hint, '')), ''), true, now())
  on conflict (match_key) do update
    set brand = excluded.brand,
        device_type = excluded.device_type,
        writes_hc = excluded.writes_hc,
        hc_hint = excluded.hc_hint,
        is_active = true,
        updated_at = now();
  return jsonb_build_object('ok', true, 'match_key', v_key);
end;
$$;

revoke all on function public.admin_unknown_device_sources() from public;
revoke all on function public.admin_unknown_device_sources() from anon;
grant execute on function public.admin_unknown_device_sources() to authenticated, service_role;
revoke all on function public.admin_upsert_device_source(text, text, text, boolean, text) from public;
revoke all on function public.admin_upsert_device_source(text, text, text, boolean, text) from anon;
grant execute on function public.admin_upsert_device_source(text, text, text, boolean, text) to authenticated, service_role;
