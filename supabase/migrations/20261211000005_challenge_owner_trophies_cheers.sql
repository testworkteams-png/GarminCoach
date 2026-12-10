-- web v250 / engine v107 — Mücadele: kurucu araçları (sil, üye çıkar, ad değiştir, kod yenile, ayrılınca devir),
-- kupa dolabı (haftalık sonuç kaydı), tezahürat / dürt (günde kişi başına bir), bugünün yıldızı (bugünkü adım).

-- Üyeyi istemciye kimliğini (user_id) göstermeden işaret etmek için opak anahtar.
alter table public.challenge_members add column if not exists member_ref uuid not null default gen_random_uuid();
create unique index if not exists challenge_members_ref_idx on public.challenge_members (member_ref);

-- Haftalık sonuç (Pazartesi cron'u yazar). Kupa = rank 1 kayıt sayısı.
create table if not exists public.challenge_week_results (
  group_id uuid not null references public.challenge_groups (id) on delete cascade,
  week_start date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  rank int not null,
  steps bigint not null,
  created_at timestamptz not null default now(),
  primary key (group_id, week_start, user_id)
);
alter table public.challenge_week_results enable row level security;
grant select, insert, update, delete on public.challenge_week_results to service_role;

-- Tezahürat kaydı: aynı kişiden aynı kişiye günde bir.
create table if not exists public.challenge_cheers (
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  day date not null,
  group_id uuid not null references public.challenge_groups (id) on delete cascade,
  kind text not null check (kind in ('clap', 'poke')),
  created_at timestamptz not null default now(),
  primary key (from_user, to_user, day)
);
alter table public.challenge_cheers enable row level security;
grant select, insert, update, delete on public.challenge_cheers to service_role;

-- Kurucu kontrolü
create or replace function public.challenge_assert_owner(p_group uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Oturum gerekli'; end if;
  if not exists (select 1 from challenge_groups where id = p_group and owner_id = auth.uid()) then
    raise exception 'Bunu yalnız grubun kurucusu yapabilir';
  end if;
end;
$$;
revoke all on function public.challenge_assert_owner(uuid) from public, anon, authenticated;

create or replace function public.challenge_delete(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform challenge_assert_owner(p_group);
  delete from challenge_groups where id = p_group;
end;
$$;

create or replace function public.challenge_kick(p_group uuid, p_ref uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  perform challenge_assert_owner(p_group);
  select user_id into v_uid from challenge_members where group_id = p_group and member_ref = p_ref;
  if v_uid is null then raise exception 'Üye bulunamadı'; end if;
  if v_uid = auth.uid() then raise exception 'Kendini çıkaramazsın; grubu silebilir ya da ayrılabilirsin'; end if;
  delete from challenge_members where group_id = p_group and user_id = v_uid;
end;
$$;

create or replace function public.challenge_rename(p_group uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_name text := left(btrim(coalesce(p_name, '')), 40);
begin
  perform challenge_assert_owner(p_group);
  if v_name = '' then raise exception 'Grup adı gerekli'; end if;
  update challenge_groups set name = v_name where id = p_group;
end;
$$;

create or replace function public.challenge_new_code(p_group uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  perform challenge_assert_owner(p_group);
  loop
    v_code := 'VA-' || (
      select string_agg(substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1), '')
      from generate_series(1, 4)
    );
    exit when not exists (select 1 from challenge_groups where invite_code = v_code);
  end loop;
  update challenge_groups set invite_code = v_code where id = p_group;
  return v_code;
end;
$$;

-- Ayrılma: kurucu ayrılırsa sahiplik en eski üyeye geçer; kimse kalmazsa grup silinir.
create or replace function public.challenge_leave(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_next uuid;
begin
  if auth.uid() is null then raise exception 'Oturum gerekli'; end if;
  delete from challenge_members where group_id = p_group and user_id = auth.uid();
  select user_id into v_next from challenge_members where group_id = p_group order by joined_at limit 1;
  if v_next is null then
    delete from challenge_groups where id = p_group;
  else
    update challenge_groups set owner_id = v_next where id = p_group and owner_id = auth.uid();
  end if;
end;
$$;

-- Sıralama: + üye anahtarı, kurucu mu, kupa sayısı, bugünkü adım, bugün tezahürat gönderdim mi.
drop function if exists public.challenge_leaderboard(uuid);
create function public.challenge_leaderboard(p_group uuid)
returns table (
  display_name text, device text, steps bigint, last_sync timestamptz, is_me boolean, week_start date, week_end date,
  member_ref uuid, is_owner boolean, trophies int, today_steps bigint, cheered_today boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_start date := date_trunc('week', (now() at time zone 'Europe/Istanbul'))::date;
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()
                 and share_consent_at is not null) then
    raise exception 'Sıralamayı görmek için adım paylaşımını onayla';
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
    v_start + 6,
    m.member_ref,
    m.user_id = g.owner_id,
    (select count(*)::int from challenge_week_results r where r.group_id = p_group and r.user_id = m.user_id and r.rank = 1),
    coalesce((select sum(b.steps) from daily_biometrics b
              where b.user_id = m.user_id and b.log_date = v_today and not b.steps_manual), 0)::bigint,
    exists (select 1 from challenge_cheers c where c.from_user = auth.uid() and c.to_user = m.user_id and c.day = v_today)
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  left join athlete_settings s on s.user_id = m.user_id
  where m.group_id = p_group and m.share_consent_at is not null
  order by 3 desc, m.joined_at;
end;
$$;

-- Geçen haftanın şampiyonu (kayıt varsa).
create or replace function public.challenge_last_champion(p_group uuid)
returns table (display_name text, steps bigint, week_start date, is_me boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()
                 and share_consent_at is not null) then
    return;
  end if;
  return query
  select coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Üye'), r.steps, r.week_start, r.user_id = auth.uid()
  from challenge_week_results r
  left join athlete_settings s on s.user_id = r.user_id
  where r.group_id = p_group and r.rank = 1
  order by r.week_start desc
  limit 1;
end;
$$;

-- Tezahürat: yalnız sunucu (motor) çağırır; gönderen ve alan aynı grubun onaylı üyesi olmalı, günde bir.
create or replace function public.challenge_cheer_record(p_from uuid, p_group uuid, p_ref uuid, p_kind text)
returns table (to_user uuid, from_name text, group_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_to uuid;
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if p_kind not in ('clap', 'poke') then raise exception 'Geçersiz tezahürat'; end if;
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = p_from and share_consent_at is not null) then
    raise exception 'Bu grubun üyesi değilsin';
  end if;
  select m.user_id into v_to from challenge_members m
  where m.group_id = p_group and m.member_ref = p_ref and m.share_consent_at is not null;
  if v_to is null then raise exception 'Üye bulunamadı'; end if;
  if v_to = p_from then raise exception 'Kendine tezahürat gönderemezsin'; end if;
  insert into challenge_cheers (from_user, to_user, day, group_id, kind) values (p_from, v_to, v_today, p_group, p_kind)
  on conflict do nothing;
  if not found then raise exception 'Bugün ona zaten gönderdin'; end if;
  return query
  select v_to,
         coalesce(nullif(split_part(btrim((select display_name from athlete_settings where user_id = p_from)), ' ', 1), ''), 'Bir arkadaşın'),
         (select name from challenge_groups where id = p_group);
end;
$$;
revoke all on function public.challenge_cheer_record(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.challenge_cheer_record(uuid, uuid, uuid, text) to service_role;

revoke all on function public.challenge_delete(uuid) from public, anon;
revoke all on function public.challenge_kick(uuid, uuid) from public, anon;
revoke all on function public.challenge_rename(uuid, text) from public, anon;
revoke all on function public.challenge_new_code(uuid) from public, anon;
revoke all on function public.challenge_leave(uuid) from public, anon;
revoke all on function public.challenge_leaderboard(uuid) from public, anon;
revoke all on function public.challenge_last_champion(uuid) from public, anon;
grant execute on function public.challenge_delete(uuid) to authenticated;
grant execute on function public.challenge_kick(uuid, uuid) to authenticated;
grant execute on function public.challenge_rename(uuid, text) to authenticated;
grant execute on function public.challenge_new_code(uuid) to authenticated;
grant execute on function public.challenge_leave(uuid) to authenticated;
grant execute on function public.challenge_leaderboard(uuid) to authenticated;
grant execute on function public.challenge_last_champion(uuid) to authenticated;
