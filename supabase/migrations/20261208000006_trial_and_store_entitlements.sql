-- v166 — 7 günlük Pro deneme + mağaza (Google Play / App Store) abonelik altyapısı
--
-- Etkin plan = şu an geçerli olan en yüksek hak:
--   * yönetici planı      : athlete_settings.plan_tier / plan_expires_at (panelden, değişmedi)
--   * deneme              : athlete_settings.trial_ends_at (deneme her zaman Pro)
--   * mağaza aboneliği    : athlete_settings.store_tier / store_expires_at (plan_entitlements defterinden türetilir)
-- Mağaza olayları (RevenueCat webhook → store-webhook Edge Function) plan_entitlements defterine yazılır;
-- tetikleyici en iyi geçerli mağaza hakkını athlete_settings.store_* sütunlarına yansıtır.

-- 1. athlete_settings: deneme ve mağaza sütunları
alter table public.athlete_settings
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists store_tier text,
  add column if not exists store_expires_at timestamptz,
  add column if not exists store_source text,
  add column if not exists store_product_id text,
  add column if not exists store_will_renew boolean;

alter table public.athlete_settings
  drop constraint if exists athlete_settings_store_tier_check;
alter table public.athlete_settings
  add constraint athlete_settings_store_tier_check
  check (store_tier is null or store_tier in ('plus', 'pro'));

-- 2. Koruma tetikleyicisi: kullanıcı kendi plan/deneme/mağaza sütunlarını değiştiremez
create or replace function public.guard_athlete_settings_admin_cols()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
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

revoke all on function public.guard_athlete_settings_admin_cols() from public, anon, authenticated;

-- 3. Deneme kayıtları: e-posta özeti başına tek deneme (hesap silinip aynı e-postayla yeniden açılsa da)
create table if not exists public.trial_claims (
  email_hash text primary key,
  user_id uuid references auth.users(id) on delete set null,
  trial_days integer not null default 7,
  claimed_at timestamptz not null default now()
);
alter table public.trial_claims enable row level security;
grant select, insert, update, delete on public.trial_claims to service_role;

-- 4. Hak defteri (deneme, yönetici, mağaza, promosyon geçmişi)
create table if not exists public.plan_entitlements (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('trial', 'admin', 'invite', 'google_play', 'app_store', 'stripe', 'promo')),
  tier text not null check (tier in ('plus', 'pro')),
  status text not null default 'active' check (status in ('active', 'grace', 'canceled', 'expired', 'refunded', 'paused')),
  period_type text,
  product_id text,
  store_transaction_id text,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  will_renew boolean,
  environment text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plan_entitlements_source_txn_key unique (source, store_transaction_id)
);
create index if not exists plan_entitlements_user_idx on public.plan_entitlements (user_id, expires_at desc);
alter table public.plan_entitlements enable row level security;
drop policy if exists plan_entitlements_select_own on public.plan_entitlements;
create policy plan_entitlements_select_own on public.plan_entitlements
  for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.plan_entitlements to authenticated;
grant select, insert, update, delete on public.plan_entitlements to service_role;
grant usage, select on sequence public.plan_entitlements_id_seq to service_role;

-- 5. Mağaza ürün kataloğu (mağaza panellerindeki ürün kimlikleriyle aynı olmalı; yayına kadar pasif)
create table if not exists public.store_products (
  product_id text primary key,
  platform text not null default 'any' check (platform in ('any', 'google_play', 'app_store')),
  tier text not null check (tier in ('plus', 'pro')),
  period text not null check (period in ('P1W', 'P1M', 'P3M', 'P6M', 'P1Y', 'LIFETIME')),
  trial_days integer not null default 0,
  display_name text not null,
  price_hint text,
  sort_order integer not null default 0,
  is_active boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.store_products enable row level security;
drop policy if exists store_products_read_active on public.store_products;
create policy store_products_read_active on public.store_products
  for select to authenticated using (is_active);
grant select on public.store_products to authenticated;
grant select, insert, update, delete on public.store_products to service_role;

insert into public.store_products (product_id, tier, period, display_name, sort_order)
values
  ('vitalarc_plus_monthly', 'plus', 'P1M', 'Plus · Aylık', 10),
  ('vitalarc_plus_yearly', 'plus', 'P1Y', 'Plus · Yıllık', 20),
  ('vitalarc_pro_monthly', 'pro', 'P1M', 'Pro · Aylık', 30),
  ('vitalarc_pro_yearly', 'pro', 'P1Y', 'Pro · Yıllık', 40)
on conflict (product_id) do nothing;

-- 6. Ham mağaza olayları (idempotent: aynı olay iki kez işlenmez)
create table if not exists public.store_events (
  id bigserial primary key,
  provider text not null,
  event_id text not null unique,
  event_type text,
  app_user_id text,
  environment text,
  payload jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);
alter table public.store_events enable row level security;
grant select, insert, update, delete on public.store_events to service_role;
grant usage, select on sequence public.store_events_id_seq to service_role;

-- 7. Defterden athlete_settings.store_* yansıtması
create or replace function public.refresh_store_plan(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  select e.tier, e.expires_at, e.source, e.product_id, e.will_renew
    into r
    from public.plan_entitlements e
   where e.user_id = p_user
     and e.source in ('google_play', 'app_store', 'stripe', 'promo')
     and e.status in ('active', 'grace', 'canceled')
     and (e.expires_at is null or e.expires_at > now())
   order by case e.tier when 'pro' then 2 else 1 end desc, e.expires_at desc nulls first
   limit 1;

  update public.athlete_settings
     set store_tier = r.tier,
         store_expires_at = r.expires_at,
         store_source = r.source,
         store_product_id = r.product_id,
         store_will_renew = r.will_renew
   where user_id = p_user;
end;
$$;

revoke all on function public.refresh_store_plan(uuid) from public, anon, authenticated;
grant execute on function public.refresh_store_plan(uuid) to service_role;

create or replace function public.plan_entitlements_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.plan_entitlements_refresh_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_store_plan(coalesce(new.user_id, old.user_id));
  return null;
end;
$$;

revoke all on function public.plan_entitlements_after_write() from public, anon, authenticated;
revoke all on function public.plan_entitlements_refresh_trg() from public, anon, authenticated;

drop trigger if exists trg_plan_entitlements_touch on public.plan_entitlements;
create trigger trg_plan_entitlements_touch
  before update on public.plan_entitlements
  for each row execute function public.plan_entitlements_after_write();

drop trigger if exists trg_plan_entitlements_refresh on public.plan_entitlements;
create trigger trg_plan_entitlements_refresh
  after insert or update or delete on public.plan_entitlements
  for each row execute function public.plan_entitlements_refresh_trg();
