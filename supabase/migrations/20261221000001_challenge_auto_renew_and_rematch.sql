-- Mücadele Adım 2: Pazartesi otomatik yeni tur, üye 'Yeni tur iste' bildirimi ve geç eşitleme uzlaştırması.

alter table public.challenge_groups
  add column if not exists auto_renew boolean not null default false,
  add column if not exists rematch_requested_at timestamptz,
  add column if not exists rematch_requested_by uuid references auth.users (id) on delete set null;

-- Kullanıcının ilk grubu (+ tur bilgileri, otomatik yenileme ve günlük istek durumu).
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
  round_ended_at timestamptz,
  auto_renew boolean,
  rematch_requested_today boolean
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
    g.round_ended_at,
    g.auto_renew,
    (g.rematch_requested_at is not null
      and (g.rematch_requested_at at time zone 'Europe/Istanbul')::date = (now() at time zone 'Europe/Istanbul')::date)
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
  limit 1;
$$;
revoke all on function public.challenge_my_group() from public, anon;
grant execute on function public.challenge_my_group() to authenticated;

-- Kurucu Pazartesi otomatik yeni tur anahtarını açar/kapatır.
create or replace function public.challenge_set_auto_renew(p_group uuid, p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  g challenge_groups%rowtype;
begin
  if v_uid is null then
    raise exception 'Oturum gerekli';
  end if;
  select * into g from challenge_groups where id = p_group for update;
  if g.id is null or g.owner_id is distinct from v_uid then
    raise exception 'Bunu yalnız grubun kurucusu yapabilir';
  end if;
  update challenge_groups
     set auto_renew = coalesce(p_enabled, false)
   where id = p_group;
  return coalesce(p_enabled, false);
end;
$$;
revoke all on function public.challenge_set_auto_renew(uuid, boolean) from public, anon;
grant execute on function public.challenge_set_auto_renew(uuid, boolean) to authenticated;

-- Üye biten turda kurucuya günde en fazla 1 kez 'Yeni tur iste' bildirimi kaydı oluşturur (yalnız service_role).
create or replace function public.challenge_request_rematch_record(p_user uuid, p_group uuid)
returns table (owner_id uuid, group_name text, requester_name text, round_no int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  g challenge_groups%rowtype;
begin
  select * into g from challenge_groups where id = p_group for update;
  if g.id is null then
    raise exception 'Grup bulunamadı';
  end if;
  if g.owner_id = p_user then
    raise exception 'Kurucu yeni turu doğrudan başlatabilir';
  end if;
  if not exists (
    select 1 from challenge_members
    where group_id = p_group and user_id = p_user and share_consent_at is not null
  ) then
    raise exception 'Önce adım paylaşımını onayla';
  end if;
  if not (g.round_status = 'ended' or v_today > g.round_end) then
    raise exception 'Mücadele hâlâ devam ediyor';
  end if;
  if g.rematch_requested_at is not null
     and (g.rematch_requested_at at time zone 'Europe/Istanbul')::date = v_today then
    raise exception 'Bugün kurucuya zaten yeni tur isteği gönderildi';
  end if;

  update challenge_groups
     set rematch_requested_at = now(),
         rematch_requested_by = p_user
   where id = p_group;

  return query
  select g.owner_id, g.name, challenge_member_label(p_group, p_user), g.round_no;
end;
$$;
revoke all on function public.challenge_request_rematch_record(uuid, uuid) from public, anon, authenticated;
grant execute on function public.challenge_request_rematch_record(uuid, uuid) to service_role;

-- Mücadele turunu bitirir veya sonradan gelen eşitlemeler için sessizce uzlaştırır (yalnız service_role).
drop function if exists public.challenge_finish_round_record(uuid, uuid);
create or replace function public.challenge_finish_round_record(p_group uuid, p_owner uuid default null, p_reconcile boolean default false)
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
  if g.round_status = 'ended' and not coalesce(p_reconcile, false) then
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
    on conflict on constraint challenge_week_results_pkey do update
      set rank = excluded.rank,
          steps = excluded.steps,
          round_end = excluded.round_end,
          round_mode = excluded.round_mode,
          goal_steps = excluded.goal_steps;
  else
    v_winner_id := null;
  end if;

  update challenge_groups
     set round_status = 'ended',
         round_ended_at = coalesce(round_ended_at, now()),
         round_winner_id = v_winner_id
   where id = p_group;

  if not coalesce(p_reconcile, false) then
    update challenge_members
       set last_rank = null
     where group_id = p_group;
  end if;

  return query
  select
    t.user_id, t.rn, t.steps, t.first_name, g.name,
    coalesce(v_winner_name, ''), coalesce(v_winner_steps, 0)::bigint,
    g.round_no, g.round_start, g.round_end, g.round_mode, t.is_first_group, v_total
  from _tmp_finish_board t
  order by t.rn;
end;
$$;
revoke all on function public.challenge_finish_round_record(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.challenge_finish_round_record(uuid, uuid, boolean) to service_role;

-- Son 24 saatte biten turlar için sessiz sonuç ve kazanan uzlaştırması (yalnız service_role).
create or replace function public.challenge_reconcile_recent_rounds()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_count int := 0;
  r record;
begin
  for r in
    select id
      from challenge_groups
     where round_status = 'ended'
       and round_end >= v_today - 1
  loop
    perform challenge_finish_round_record(r.id, null, true);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.challenge_reconcile_recent_rounds() from public, anon, authenticated;
grant execute on function public.challenge_reconcile_recent_rounds() to service_role;

-- Kurucu yeni mücadele turu (rövanş) başlatır; önceki yeni tur isteği temizlenir (yalnız service_role).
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
    perform challenge_finish_round_record(p_group, null, false);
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
         goal_week = v_today,
         rematch_requested_at = null,
         rematch_requested_by = null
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

-- Pazartesi otomatik yeni tur: süresi dolup biten ve auto_renew açık olan gruplarda yeni tur başlatır (yalnız service_role).
create or replace function public.challenge_auto_renew_due()
returns table (
  group_id uuid, group_name text, round_no int, round_start date, round_end date,
  round_mode text, goal_steps int, duration_days int, notify_users uuid[]
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  g challenge_groups%rowtype;
  v_users uuid[];
  v_dur int;
  v_next int;
  v_end date;
begin
  for g in
    select cg.*
      from challenge_groups cg
     where cg.auto_renew = true
       and cg.round_status = 'ended'
       and cg.round_end < v_today
     order by cg.id
     for update skip locked
  loop
    select coalesce(array_agg(m.user_id), '{}')
      into v_users
      from challenge_members m
      left join athlete_settings s on s.user_id = m.user_id
     where m.group_id = g.id
       and m.share_consent_at is not null
       and s.deletion_requested_at is null
       and coalesce(s.is_active, true);

    if coalesce(array_length(v_users, 1), 0) < 1 then
      continue;
    end if;

    v_dur := (g.round_end - g.round_start + 1);
    if v_dur not in (3, 7, 14) then
      v_dur := 7;
    end if;
    v_next := g.round_no + 1;
    v_end := v_today + (v_dur - 1);

    update challenge_groups cg
       set round_no = v_next,
           round_status = 'active',
           round_start = v_today,
           round_end = v_end,
           round_ended_at = null,
           round_winner_id = null,
           goal_changes = 0,
           goal_week = v_today,
           rematch_requested_at = null,
           rematch_requested_by = null
     where cg.id = g.id;

    update challenge_members cm
       set last_rank = null,
           overtake_notified_on = null
     where cm.group_id = g.id;

    group_id := g.id;
    group_name := g.name;
    round_no := v_next;
    round_start := v_today;
    round_end := v_end;
    round_mode := g.round_mode;
    goal_steps := g.weekly_goal;
    duration_days := v_dur;
    notify_users := v_users;
    return next;
  end loop;
end;
$$;
revoke all on function public.challenge_auto_renew_due() from public, anon, authenticated;
grant execute on function public.challenge_auto_renew_due() to service_role;
