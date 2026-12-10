-- web v245 — Mücadele katılım kuralları:
-- 1) Yalnız VitalArc üyeleri katılır (fonksiyonlar zaten oturum ister; davet linki üyeyi gruba yönlendirir).
-- 2) Adımını paylaşmayan katılamaz: grup kurma / katılma için açık onay (share_consent_at) ve son 7 günde saatten
--    (elle değil) en az bir gün adım gerekir. Onaysız üye sıralamada ve bildirimlerde yer almaz, sıralamayı göremez.
--    Onayı geri çekmek = gruptan ayrılmak. Bu migrasyondan önce katılmış üyeler bir kez onaylar (challenge_consent).

alter table public.challenge_members add column if not exists share_consent_at timestamptz;

create or replace function public.challenge_has_watch_steps(p_uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from daily_biometrics b
    where b.user_id = p_uid
      and b.log_date >= (now() at time zone 'Europe/Istanbul')::date - 6
      and coalesce(b.steps, 0) > 0
      and not b.steps_manual
  );
$$;
revoke all on function public.challenge_has_watch_steps(uuid) from public, anon, authenticated;

drop function if exists public.challenge_my_group();
create function public.challenge_my_group()
returns table (group_id uuid, name text, invite_code text, member_count int, is_owner boolean, consented boolean)
language sql
security definer
set search_path = public
stable
as $$
  select g.id, g.name, g.invite_code,
         (select count(*)::int from challenge_members m2 where m2.group_id = g.id),
         g.owner_id = auth.uid(),
         m.share_consent_at is not null
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
  limit 1;
$$;

drop function if exists public.challenge_create(text);
create function public.challenge_create(p_name text, p_consent boolean default false)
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
  if not coalesce(p_consent, false) then raise exception 'Adım paylaşımını onaylaman gerekiyor'; end if;
  if not challenge_has_watch_steps(v_uid) then
    raise exception 'Önce saatini bağla: son 7 günde saatten adım gelmedi';
  end if;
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
  insert into challenge_members (group_id, user_id, share_consent_at) values (v_id, v_uid, now());
  return v_id;
end;
$$;

drop function if exists public.challenge_join(text);
create function public.challenge_join(p_code text, p_consent boolean default false)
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
  if not coalesce(p_consent, false) then raise exception 'Adım paylaşımını onaylaman gerekiyor'; end if;
  if not challenge_has_watch_steps(v_uid) then
    raise exception 'Önce saatini bağla: son 7 günde saatten adım gelmedi';
  end if;
  if exists (select 1 from challenge_members where group_id = v_id and user_id = v_uid) then
    update challenge_members set share_consent_at = coalesce(share_consent_at, now())
    where group_id = v_id and user_id = v_uid;
    return v_id;
  end if;
  if (select count(*) from challenge_members where group_id = v_id) >= 20 then
    raise exception 'Grup dolu (en çok 20 kişi)';
  end if;
  insert into challenge_members (group_id, user_id, share_consent_at) values (v_id, v_uid, now());
  return v_id;
end;
$$;

-- Kural öncesi katılmış üyenin bir kerelik onayı.
create or replace function public.challenge_consent(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Oturum gerekli'; end if;
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()) then
    raise exception 'Bu grubun üyesi değilsin';
  end if;
  if not challenge_has_watch_steps(auth.uid()) then
    raise exception 'Önce saatini bağla: son 7 günde saatten adım gelmedi';
  end if;
  update challenge_members set share_consent_at = coalesce(share_consent_at, now())
  where group_id = p_group and user_id = auth.uid();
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
    v_start + 6
  from challenge_members m
  left join athlete_settings s on s.user_id = m.user_id
  where m.group_id = p_group and m.share_consent_at is not null
  order by 3 desc, m.joined_at;
end;
$$;

create or replace function public.challenge_week_board(p_week_start date)
returns table (group_id uuid, group_name text, user_id uuid, first_name text, steps bigint, joined_at timestamptz, is_first_group boolean)
language sql
security definer
set search_path = public
stable
as $$
  select m.group_id, g.name, m.user_id,
    coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Üye'),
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

revoke all on function public.challenge_my_group() from public, anon;
revoke all on function public.challenge_create(text, boolean) from public, anon;
revoke all on function public.challenge_join(text, boolean) from public, anon;
revoke all on function public.challenge_consent(uuid) from public, anon;
grant execute on function public.challenge_my_group() to authenticated;
grant execute on function public.challenge_create(text, boolean) to authenticated;
grant execute on function public.challenge_join(text, boolean) to authenticated;
grant execute on function public.challenge_consent(uuid) to authenticated;
