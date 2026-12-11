-- web v261 — Mücadele: aynı ilk adlı üyeler ayırt edilir. Grupta onaylı başka bir üye aynı ilk adı taşıyorsa ad
-- "Ali Y." biçiminde soyadının baş harfiyle gösterilir (sıralama, şampiyon, tezahürat ve sıralama bildirimleri).
-- Soyadı yoksa yalnız ilk ad kalır. Tam soyadı hiçbir yerde paylaşılmaz.

create or replace function public.challenge_member_label(p_group uuid, p_uid uuid, p_fallback text default 'Üye')
returns text
language sql
stable
security definer
set search_path = public
as $$
  with p as (
    select split_part(n, ' ', 1) f,
           case when position(' ' in n) > 0 then substring(n from '([^ ]+)$') else '' end sur
    from (select regexp_replace(btrim(coalesce(display_name, '')), '\s+', ' ', 'g') n
          from athlete_settings where user_id = p_uid) x
  )
  select case
    when coalesce(p.f, '') = '' then p_fallback
    when p.sur <> '' and exists (
      select 1 from challenge_members m join athlete_settings s on s.user_id = m.user_id
      where m.group_id = p_group and m.user_id <> p_uid and m.share_consent_at is not null
        and lower(split_part(btrim(s.display_name), ' ', 1)) = lower(p.f))
      then p.f || ' ' || upper(left(p.sur, 1)) || '.'
    else p.f end
  from (select 1) d left join p on true;
$$;
revoke all on function public.challenge_member_label(uuid, uuid, text) from public, anon, authenticated;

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
  v_start date := date_trunc('week', (now() at time zone 'Europe/Istanbul'))::date;
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()
                 and share_consent_at is not null) then
    raise exception 'Sıralamayı görmek için adım paylaşımını onayla';
  end if;
  return query
  select
    challenge_member_label(p_group, m.user_id),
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
  order by r.week_start desc
  limit 1;
end;
$$;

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
         challenge_member_label(p_group, p_from, 'Bir arkadaşın'),
         (select name from challenge_groups where id = p_group);
end;
$$;

create or replace function public.challenge_week_board(p_week_start date)
returns table (group_id uuid, group_name text, user_id uuid, first_name text, steps bigint, joined_at timestamptz, is_first_group boolean)
language sql
stable
security definer
set search_path = public
as $$
  select m.group_id, g.name, m.user_id,
    challenge_member_label(m.group_id, m.user_id),
    coalesce((select sum(b.steps) from daily_biometrics b
              where b.user_id = m.user_id and b.log_date between p_week_start and p_week_start + 6
                and not b.steps_manual), 0)::bigint,
    m.joined_at,
    m.group_id = (select m2.group_id from challenge_members m2 where m2.user_id = m.user_id order by m2.joined_at limit 1)
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  left join athlete_settings s on s.user_id = m.user_id
  where s.deletion_requested_at is null and coalesce(s.is_active, true)
    and m.share_consent_at is not null;
$$;
