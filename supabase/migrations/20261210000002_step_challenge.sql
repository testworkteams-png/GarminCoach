-- web v229 / engine v101 — Mücadele (Faz 1): davet koduyla kurulan gruplarda haftalık adım yarışı.
-- Gizlilik: tablolara istemciden doğrudan erişim yoktur (RLS açık, politika yok); her şey aşağıdaki SECURITY DEFINER
-- fonksiyonlarla yapılır. Sıralama yalnız grup üyesine, yalnız ad (profil adının ilk kelimesi), saat markası,
-- haftalık adım toplamı ve son eşitleme zamanını döndürür; başka hiçbir sağlık verisi paylaşılmaz.
-- Adalet: elle girilen adım (`upsertBiometric`) `daily_biometrics.steps_manual = true` olur ve yarışa sayılmaz;
-- saatten eşitleme (Garmin / Health Connect) aynı günü yeniden `false` yapar.
-- Hafta: Pazartesi–Pazar, İstanbul saatiyle.

alter table public.daily_biometrics add column if not exists steps_manual boolean not null default false;

create table if not exists public.challenge_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique check (invite_code ~ '^VA-[A-Z2-9]{4}$'),
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.challenge_members (
  group_id uuid not null references public.challenge_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists challenge_members_user_idx on public.challenge_members (user_id);

alter table public.challenge_groups enable row level security;
alter table public.challenge_members enable row level security;
grant select, insert, update, delete on public.challenge_groups to service_role;
grant select, insert, update, delete on public.challenge_members to service_role;

-- Kullanıcının ilk (en eski) grubu; grubu yoksa boş döner.
create or replace function public.challenge_my_group()
returns table (group_id uuid, name text, invite_code text, member_count int, is_owner boolean)
language sql
security definer
set search_path = public
stable
as $$
  select g.id, g.name, g.invite_code,
         (select count(*)::int from challenge_members m2 where m2.group_id = g.id),
         g.owner_id = auth.uid()
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
  limit 1;
$$;

create or replace function public.challenge_create(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(btrim(coalesce(p_name, '')), 40);
  v_code text;
  v_id uuid;
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if v_uid is null then raise exception 'Oturum gerekli'; end if;
  if v_name = '' then raise exception 'Grup adı gerekli'; end if;
  if (select count(*) from challenge_groups where owner_id = v_uid) >= 3 then
    raise exception 'En çok 3 grup kurabilirsin';
  end if;
  loop
    v_code := 'VA-' || (
      select string_agg(substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1), '')
      from generate_series(1, 4)
    );
    exit when not exists (select 1 from challenge_groups where invite_code = v_code);
  end loop;
  insert into challenge_groups (name, invite_code, owner_id) values (v_name, v_code, v_uid) returning id into v_id;
  insert into challenge_members (group_id, user_id) values (v_id, v_uid);
  return v_id;
end;
$$;

create or replace function public.challenge_join(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Oturum gerekli'; end if;
  select id into v_id from challenge_groups where invite_code = upper(btrim(coalesce(p_code, '')));
  if v_id is null then raise exception 'Davet kodu bulunamadı'; end if;
  if exists (select 1 from challenge_members where group_id = v_id and user_id = v_uid) then return v_id; end if;
  if (select count(*) from challenge_members where group_id = v_id) >= 20 then
    raise exception 'Grup dolu (en çok 20 kişi)';
  end if;
  insert into challenge_members (group_id, user_id) values (v_id, v_uid);
  return v_id;
end;
$$;

-- Ayrılan son kişiyse grup da silinir.
create or replace function public.challenge_leave(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Oturum gerekli'; end if;
  delete from challenge_members where group_id = p_group and user_id = auth.uid();
  if not exists (select 1 from challenge_members where group_id = p_group) then
    delete from challenge_groups where id = p_group;
  end if;
end;
$$;

create or replace function public.challenge_leaderboard(p_group uuid)
returns table (display_name text, device text, steps bigint, last_sync timestamptz, is_me boolean, week_start date, week_end date)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_start date := date_trunc('week', (now() at time zone 'Europe/Istanbul'))::date;
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()) then
    raise exception 'Bu grubun üyesi değilsin';
  end if;
  return query
  select
    coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Üye'),
    case lower(coalesce(s.device_brand, ''))
      when 'garmin' then 'Garmin' when 'samsung' then 'Samsung' when 'fitbit' then 'Fitbit'
      when 'apple' then 'Apple' else 'Saat' end,
    coalesce((select sum(b.steps) from daily_biometrics b
              where b.user_id = m.user_id and b.log_date between v_start and v_start + 6
                and not b.steps_manual), 0)::bigint,
    (select max(b.updated_at) from daily_biometrics b where b.user_id = m.user_id and not b.steps_manual),
    m.user_id = auth.uid(),
    v_start,
    v_start + 6
  from challenge_members m
  left join athlete_settings s on s.user_id = m.user_id
  where m.group_id = p_group
  order by 3 desc, m.joined_at;
end;
$$;

revoke all on function public.challenge_my_group() from public, anon;
revoke all on function public.challenge_create(text) from public, anon;
revoke all on function public.challenge_join(text) from public, anon;
revoke all on function public.challenge_leave(uuid) from public, anon;
revoke all on function public.challenge_leaderboard(uuid) from public, anon;
grant execute on function public.challenge_my_group() to authenticated;
grant execute on function public.challenge_create(text) to authenticated;
grant execute on function public.challenge_join(text) to authenticated;
grant execute on function public.challenge_leave(uuid) to authenticated;
grant execute on function public.challenge_leaderboard(uuid) to authenticated;
