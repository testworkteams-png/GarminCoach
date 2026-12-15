-- Mücadele Model A: Grup kalıcı, mücadele biter + kurucu yeni tur (rövanş) başlatır.
-- Süreler: 3 gün (sprint) / 7 gün (1 hafta) / 14 gün (2 hafta).
-- Modlar: most_steps (en çok adım) / first_to_goal (hedefe ilk ulaşan).

alter table public.challenge_groups
  add column if not exists round_no int not null default 1 check (round_no >= 1),
  add column if not exists round_status text not null default 'active' check (round_status in ('active', 'ended')),
  add column if not exists round_mode text not null default 'most_steps' check (round_mode in ('most_steps', 'first_to_goal')),
  add column if not exists round_start date not null default date_trunc('week', now() at time zone 'Europe/Istanbul')::date,
  add column if not exists round_end date not null default (date_trunc('week', now() at time zone 'Europe/Istanbul')::date + 6),
  add column if not exists round_ended_at timestamptz,
  add column if not exists round_winner_id uuid references auth.users (id) on delete set null;

do $$
declare
  v_con text;
begin
  select conname into v_con
  from pg_constraint
  where conrelid = 'public.challenge_groups'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%weekly_goal%';
  if v_con is not null then
    execute format('alter table public.challenge_groups drop constraint %I', v_con);
  end if;
end $$;

alter table public.challenge_groups
  add constraint challenge_groups_weekly_goal_check check (weekly_goal between 10000 and 500000);

alter table public.challenge_members
  add column if not exists skipped_round int not null default 0;

alter table public.challenge_week_results
  add column if not exists round_no int not null default 0,
  add column if not exists round_end date,
  add column if not exists round_mode text not null default 'most_steps',
  add column if not exists goal_steps int;

alter table public.challenge_week_results drop constraint if exists challenge_week_results_pkey;
alter table public.challenge_week_results add primary key (group_id, round_no, week_start, user_id);

-- Kullanıcının ilk grubu (+ tur bilgileri).
drop function if exists public.challenge_my_group();
create function public.challenge_my_group()
returns table (
  group_id uuid,
  name text,
  invite_code text,
  member_count int,
  is_owner boolean,
  consented boolean,
  weekly_goal int,
  goal_changes_left int,
  round_no int,
  round_status text,
  round_mode text,
  round_start date,
  round_end date,
  is_ended boolean,
  is_skipped boolean,
  round_ended_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select
    g.id,
    g.name,
    g.invite_code,
    (select count(*)::int from challenge_members m2 where m2.group_id = g.id),
    g.owner_id = auth.uid(),
    m.share_consent_at is not null,
    g.weekly_goal,
    2 - case when g.goal_week = date_trunc('week', now() at time zone 'Europe/Istanbul')::date then g.goal_changes else 0 end,
    g.round_no,
    g.round_status,
    g.round_mode,
    g.round_start,
    g.round_end,
    (g.round_status = 'ended' or (now() at time zone 'Europe/Istanbul')::date > g.round_end),
    (m.skipped_round = g.round_no),
    g.round_ended_at
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
  limit 1;
$$;
revoke all on function public.challenge_my_group() from public, anon;
grant execute on function public.challenge_my_group() to authenticated;

-- Sıralama: turun başlangıç-bitiş aralığını kullanır, bu turu pas geçeni hariç tutar.
create or replace function public.challenge_leaderboard(p_group uuid)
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
  v_group challenge_groups%rowtype;
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()
                 and share_consent_at is not null) then
    raise exception 'Sıralamayı görmek için adım paylaşımını onayla';
  end if;
  select * into v_group from challenge_groups where id = p_group;
  if v_group.id is null then
    return;
  end if;
  return query
  select
    challenge_member_label(p_group, m.user_id),
    case lower(coalesce(s.device_brand, ''))
      when 'garmin' then 'Garmin' when 'samsung' then 'Samsung' when 'fitbit' then 'Fitbit'
      when 'apple' then 'Apple' else 'Saat' end,
    coalesce((select sum(b.steps) from daily_biometrics b
              where b.user_id = m.user_id and b.log_date between v_group.round_start and v_group.round_end
                and not b.steps_manual), 0)::bigint,
    (select max(b.updated_at) from daily_biometrics b where b.user_id = m.user_id and not b.steps_manual),
    m.user_id = auth.uid(),
    v_group.round_start,
    v_group.round_end,
    m.member_ref,
    m.user_id = v_group.owner_id,
    (select count(*)::int from challenge_week_results r where r.group_id = p_group and r.user_id = m.user_id and r.rank = 1),
    case
      when v_group.round_status = 'active' and v_today between v_group.round_start and v_group.round_end
        then coalesce((select sum(b.steps) from daily_biometrics b
                       where b.user_id = m.user_id and b.log_date = v_today and not b.steps_manual), 0)::bigint
      else 0::bigint
    end,
    exists (select 1 from challenge_cheers c where c.from_user = auth.uid() and c.to_user = m.user_id and c.day = v_today)
  from challenge_members m
  left join athlete_settings s on s.user_id = m.user_id
  where m.group_id = p_group
    and m.share_consent_at is not null
    and m.skipped_round <> v_group.round_no
  order by 3 desc, m.joined_at;
end;
$$;
revoke all on function public.challenge_leaderboard(uuid) from public, anon;
grant execute on function public.challenge_leaderboard(uuid) to authenticated;

-- Günlük döküm: turun başlangıç-bitiş günlerini döndürür.
create or replace function public.challenge_member_days(p_group uuid, p_ref uuid)
returns table (day_date date, day_steps bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_group challenge_groups%rowtype;
  v_user uuid;
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()
                 and share_consent_at is not null) then
    raise exception 'Günlük adımları görmek için adım paylaşımını onayla';
  end if;
  select * into v_group from challenge_groups where id = p_group;
  if v_group.id is null then
    return;
  end if;
  select m.user_id into v_user from challenge_members m
   where m.group_id = p_group and m.member_ref = p_ref and m.share_consent_at is not null;
  if v_user is null then
    return;
  end if;
  return query
  select d::date,
         coalesce((select sum(b.steps) from daily_biometrics b
                   where b.user_id = v_user and b.log_date = d::date and not b.steps_manual), 0)::bigint
  from generate_series(v_group.round_start, v_group.round_end, interval '1 day') d
  order by 1;
end;
$$;
revoke all on function public.challenge_member_days(uuid, uuid) from public, anon;
grant execute on function public.challenge_member_days(uuid, uuid) to authenticated;

-- Davet önizlemesi: mevcut grupta turun tarih aralığını kullanır.
create or replace function public.challenge_preview(p_code text)
returns table(group_name text, member_count int, weekly_goal int, eligible boolean, my_steps bigint, week_start date)
language sql stable security definer set search_path = public
as $$
  with w as (select date_trunc('week', now() at time zone 'Europe/Istanbul')::date as monday)
  select g.name,
    (select count(*)::int from challenge_members m where m.group_id=g.id),
    coalesce(g.weekly_goal,70000),
    challenge_has_watch_steps(auth.uid()),
    (select sum(b.steps)::bigint from daily_biometrics b where b.user_id=auth.uid()
       and b.log_date between coalesce(g.round_start, w.monday) and coalesce(g.round_end, w.monday + 6)
       and not b.steps_manual),
    coalesce(g.round_start, w.monday)
  from w left join challenge_groups g on g.invite_code=upper(btrim(p_code))
  where auth.uid() is not null and (p_code is null or g.id is not null);
$$;
revoke all on function public.challenge_preview(text) from public, anon;
grant execute on function public.challenge_preview(text) to authenticated;

-- En son kayıtlı sonucun kürsüsü ve şampiyonu (round_no öncelikli).
create or replace function public.challenge_podium(p_group uuid)
returns table(week_start date, rank int, display_name text, steps bigint, is_me boolean)
language sql stable security definer set search_path = public
as $$
  with last_result as (
    select r.round_no, r.week_start as monday from challenge_week_results r
    where r.group_id=p_group and r.rank=1 and exists (
      select 1 from challenge_members me where me.group_id=p_group and me.user_id=auth.uid()
        and me.share_consent_at is not null)
    order by r.round_no desc, r.week_start desc
    limit 1
  )
  select r.week_start, r.rank::int, challenge_member_label(p_group,r.user_id), r.steps::bigint, r.user_id=auth.uid()
  from challenge_week_results r
  join last_result w on r.round_no = w.round_no and r.week_start = w.monday
  join challenge_members m on m.group_id=r.group_id and m.user_id=r.user_id and m.share_consent_at is not null
  where r.group_id=p_group and r.rank between 1 and 3 order by r.rank;
$$;
revoke all on function public.challenge_podium(uuid) from public, anon;
grant execute on function public.challenge_podium(uuid) to authenticated;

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
  select challenge_member_label(p_group, r.user_id), r.steps, r.week_start, r.user_id = auth.uid()
  from challenge_week_results r
  where r.group_id = p_group and r.rank = 1
  order by r.round_no desc, r.week_start desc
  limit 1;
end;
$$;
revoke all on function public.challenge_last_champion(uuid) from public, anon;
grant execute on function public.challenge_last_champion(uuid) to authenticated;

-- Aktif turda hedef güncelleme (10.000 - 500.000); biten turda kapalı.
create or replace function public.challenge_goal_change_record(p_owner uuid, p_group uuid, p_goal int)
returns table (old_goal int, new_goal int, owner_name text, group_name text, changes_left int, notify_users uuid[])
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_week date := date_trunc('week', now() at time zone 'Europe/Istanbul')::date;
  v_goal int := (round(coalesce(p_goal, 0) / 1000.0) * 1000)::int;
  g record;
  v_used int;
begin
  select * into g from challenge_groups where id = p_group for update;
  if g.id is null or g.owner_id is distinct from p_owner then
    raise exception 'Bunu yalnız grubun kurucusu yapabilir';
  end if;
  if g.round_status = 'ended' or v_today > g.round_end then
    raise exception 'Mücadele bitti; yeni tur başlatırken hedef seçebilirsin';
  end if;
  if v_goal < 10000 or v_goal > 500000 then
    raise exception 'Hedef 10.000 ile 500.000 adım arasında olmalı';
  end if;
  v_used := case when g.goal_week = v_week then g.goal_changes else 0 end;
  if v_goal = g.weekly_goal then
    raise exception 'Hedef zaten % adım', replace(to_char(v_goal, 'FM999,999,999'), ',', '.');
  end if;
  if v_used >= 2 then
    raise exception 'Bu hafta hedefi 2 kez değiştirdin; Pazartesi yenilenir';
  end if;
  update challenge_groups set weekly_goal = v_goal, goal_week = v_week, goal_changes = v_used + 1 where id = p_group;
  return query
  select g.weekly_goal, v_goal,
         coalesce(nullif(split_part(btrim((select display_name from athlete_settings where user_id = p_owner)), ' ', 1), ''), 'Kurucu'),
         g.name, 2 - (v_used + 1),
         coalesce((select array_agg(m.user_id) from challenge_members m
                   where m.group_id = p_group and m.user_id <> p_owner and m.share_consent_at is not null and m.skipped_round <> g.round_no), '{}');
end;
$$;
revoke all on function public.challenge_goal_change_record(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.challenge_goal_change_record(uuid, uuid, int) to service_role;

-- Üye kendi isteğiyle aktif turu pas geçer veya tura geri katılır.
create or replace function public.challenge_set_round_skip(p_group uuid, p_skip boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  g challenge_groups%rowtype;
begin
  if v_uid is null then raise exception 'Oturum gerekli'; end if;
  select * into g from challenge_groups where id = p_group;
  if g.id is null then raise exception 'Grup bulunamadı'; end if;
  if g.round_status = 'ended' or v_today > g.round_end then
    raise exception 'Mücadele zaten bitti';
  end if;
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = v_uid and share_consent_at is not null) then
    raise exception 'Önce adım paylaşımını onayla';
  end if;
  update challenge_members
     set skipped_round = case when p_skip is true then g.round_no else 0 end,
         last_rank = null
   where group_id = p_group and user_id = v_uid;
  return coalesce(p_skip, false);
end;
$$;
revoke all on function public.challenge_set_round_skip(uuid, boolean) from public, anon;
grant execute on function public.challenge_set_round_skip(uuid, boolean) to authenticated;

-- Saatlik cron için aktif grupların sıralama girdisi (yalnız service_role).
create or replace function public.challenge_active_board()
returns table (
  group_id uuid, group_name text, round_no int, round_mode text, round_start date, round_end date, weekly_goal int,
  user_id uuid, first_name text, steps bigint, joined_at timestamptz, is_first_group boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    g.id, g.name, g.round_no, g.round_mode, g.round_start, g.round_end, g.weekly_goal,
    m.user_id,
    coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Üye'),
    coalesce((select sum(b.steps) from daily_biometrics b
              where b.user_id = m.user_id and b.log_date between g.round_start and g.round_end
                and not b.steps_manual), 0)::bigint,
    m.joined_at,
    m.group_id = (select m2.group_id from challenge_members m2 where m2.user_id = m.user_id order by m2.joined_at limit 1)
  from challenge_groups g
  join challenge_members m on m.group_id = g.id
  left join athlete_settings s on s.user_id = m.user_id
  where g.round_status = 'active'
    and m.share_consent_at is not null
    and m.skipped_round <> g.round_no
    and s.deletion_requested_at is null
    and coalesce(s.is_active, true);
$$;
revoke all on function public.challenge_active_board() from public, anon, authenticated;
grant execute on function public.challenge_active_board() to service_role;

-- Mücadele turunu bitirir, >=2 katılımcı ve pozitif lider varsa kürsüyü kaydeder (idempotent, yalnız service_role).
create or replace function public.challenge_finish_round_record(p_group uuid, p_owner uuid default null)
returns table (
  user_id uuid, rank int, steps bigint, first_name text, group_name text, winner_name text, winner_steps bigint,
  round_no int, round_start date, round_end date, round_mode text, is_first_group boolean, total_players int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  g challenge_groups%rowtype;
  v_winner_id uuid;
  v_winner_name text;
  v_winner_steps bigint := 0;
  v_total int := 0;
begin
  select * into g from challenge_groups where id = p_group for update;
  if g.id is null then
    raise exception 'Grup bulunamadı';
  end if;
  if p_owner is not null and g.owner_id is distinct from p_owner then
    raise exception 'Bunu yalnız grubun kurucusu yapabilir';
  end if;
  if g.round_status = 'ended' then
    return;
  end if;

  create temporary table if not exists _tmp_finish_board (
    user_id uuid,
    first_name text,
    steps bigint,
    joined_at timestamptz,
    is_first_group boolean,
    rn int
  ) on commit drop;
  delete from _tmp_finish_board;

  insert into _tmp_finish_board (user_id, first_name, steps, joined_at, is_first_group, rn)
  select
    q.user_id, q.first_name, q.steps, q.joined_at, q.is_first_group,
    row_number() over (order by q.steps desc, q.joined_at asc)::int
  from (
    select
      m.user_id,
      coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Üye') as first_name,
      coalesce((select sum(b.steps) from daily_biometrics b
                where b.user_id = m.user_id and b.log_date between g.round_start and g.round_end
                  and not b.steps_manual), 0)::bigint as steps,
      m.joined_at,
      m.group_id = (select m2.group_id from challenge_members m2 where m2.user_id = m.user_id order by m2.joined_at limit 1) as is_first_group
    from challenge_members m
    left join athlete_settings s on s.user_id = m.user_id
    where m.group_id = p_group
      and m.share_consent_at is not null
      and m.skipped_round <> g.round_no
      and s.deletion_requested_at is null
      and coalesce(s.is_active, true)
  ) q;

  select count(*)::int into v_total from _tmp_finish_board;
  select t.user_id, t.first_name, t.steps
    into v_winner_id, v_winner_name, v_winner_steps
    from _tmp_finish_board t
   where t.rn = 1;

  if v_total >= 2 and coalesce(v_winner_steps, 0) > 0 then
    insert into challenge_week_results (group_id, round_no, week_start, round_end, round_mode, goal_steps, user_id, rank, steps)
    select p_group, g.round_no, g.round_start, g.round_end, g.round_mode, g.weekly_goal, t.user_id, t.rn, t.steps
      from _tmp_finish_board t
    on conflict do nothing;
  else
    v_winner_id := null;
  end if;

  update challenge_groups
     set round_status = 'ended',
         round_ended_at = now(),
         round_winner_id = v_winner_id
   where id = p_group;

  update challenge_members
     set last_rank = null
   where group_id = p_group;

  return query
  select
    t.user_id, t.rn, t.steps, t.first_name, g.name,
    coalesce(v_winner_name, ''), coalesce(v_winner_steps, 0)::bigint,
    g.round_no, g.round_start, g.round_end, g.round_mode, t.is_first_group, v_total
  from _tmp_finish_board t
  order by t.rn;
end;
$$;
revoke all on function public.challenge_finish_round_record(uuid, uuid) from public, anon, authenticated;
grant execute on function public.challenge_finish_round_record(uuid, uuid) to service_role;

-- Kurucu yeni mücadele turu (rövanş) başlatır (yalnız service_role).
create or replace function public.challenge_start_round_record(
  p_owner uuid,
  p_group uuid,
  p_duration_days int,
  p_mode text,
  p_goal int
)
returns table (
  group_name text, owner_name text, round_no int, round_start date, round_end date,
  round_mode text, goal_steps int, notify_users uuid[]
)
language plpgsql
security definer
set search_path = public
as $$
declare
  g challenge_groups%rowtype;
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_goal int := (round(coalesce(p_goal, 0) / 1000.0) * 1000)::int;
  v_next_round int;
  v_end date;
begin
  select * into g from challenge_groups where id = p_group for update;
  if g.id is null or g.owner_id is distinct from p_owner then
    raise exception 'Bunu yalnız grubun kurucusu yapabilir';
  end if;
  if p_duration_days not in (3, 7, 14) then
    raise exception 'Süre 3, 7 veya 14 gün olmalı';
  end if;
  if p_mode not in ('most_steps', 'first_to_goal') then
    raise exception 'Geçersiz mücadele kuralı';
  end if;
  if v_goal < 10000 or v_goal > 500000 then
    raise exception 'Hedef 10.000 ile 500.000 adım arasında olmalı';
  end if;
  if g.round_status = 'active' and v_today <= g.round_end then
    raise exception 'Önce mevcut mücadeleyi bitir';
  end if;
  if g.round_status = 'active' and v_today > g.round_end then
    perform challenge_finish_round_record(p_group, null);
    select * into g from challenge_groups where id = p_group;
  end if;

  v_next_round := g.round_no + 1;
  v_end := v_today + (p_duration_days - 1);

  update challenge_groups
     set round_no = v_next_round,
         round_status = 'active',
         round_mode = p_mode,
         round_start = v_today,
         round_end = v_end,
         weekly_goal = v_goal,
         round_ended_at = null,
         round_winner_id = null,
         goal_changes = 0,
         goal_week = v_today
   where id = p_group;

  update challenge_members
     set last_rank = null,
         overtake_notified_on = null
   where group_id = p_group;

  return query
  select
    g.name,
    coalesce(nullif(split_part(btrim((select display_name from athlete_settings where user_id = p_owner)), ' ', 1), ''), 'Kurucu'),
    v_next_round,
    v_today,
    v_end,
    p_mode,
    v_goal,
    coalesce((select array_agg(m.user_id) from challenge_members m
              where m.group_id = p_group and m.user_id <> p_owner and m.share_consent_at is not null), '{}');
end;
$$;
revoke all on function public.challenge_start_round_record(uuid, uuid, int, text, int) from public, anon, authenticated;
grant execute on function public.challenge_start_round_record(uuid, uuid, int, text, int) to service_role;
