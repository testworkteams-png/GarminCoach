-- Eski davet bağlantılarıyla uyumlu, kurucu kimliği içermeyen yanıt.
create or replace function public.challenge_invite_info(p_code text)
returns table(group_name text, owner_name text, member_count integer)
language sql stable security definer set search_path = public
as $$
  select g.name, 'Bir arkadaşın'::text, (select count(*)::int from challenge_members m where m.group_id=g.id)
  from challenge_groups g where g.invite_code=upper(btrim(p_code))
    and upper(btrim(p_code)) ~ '^VA-([A-Z2-9]{4}|[A-Z2-9]{6})$';
$$;

-- Davet koduyla yalnız grup özeti ve çağıranın kendi paylaşım kapsamı okunabilir.
create or replace function public.challenge_preview(p_code text)
returns table(group_name text, member_count int, weekly_goal int, eligible boolean, my_steps bigint, week_start date)
language sql stable security definer set search_path = public
as $$
  with w as (select date_trunc('week', now() at time zone 'Europe/Istanbul')::date as monday)
  select g.name, (select count(*)::int from challenge_members m where m.group_id=g.id),
    coalesce(g.weekly_goal,70000), challenge_has_watch_steps(auth.uid()),
    (select sum(b.steps)::bigint from daily_biometrics b where b.user_id=auth.uid()
       and b.log_date between w.monday and w.monday+6 and not b.steps_manual), w.monday
  from w left join challenge_groups g on g.invite_code=upper(btrim(p_code))
  where auth.uid() is not null and (p_code is null or g.id is not null);
$$;

-- Onay ve ilk telefon tercihi aynı işlemde. Açıkça verilmiş tercihi koru.
create or replace function public.challenge_enter(p_action text, p_value text, p_consent boolean)
returns boolean language plpgsql security definer set search_path = public
as $$
declare v_enabled boolean;
begin
  if auth.uid() is null or p_consent is not true then raise exception 'Katılım onayı gerekli'; end if;
  case p_action
    when 'join' then
      perform 1 from challenge_groups where invite_code=upper(btrim(p_value)) for update;
      perform challenge_join(p_value,true);
    when 'create' then perform challenge_create(p_value,true);
    when 'consent' then perform challenge_consent(p_value::uuid);
    else raise exception 'Geçersiz işlem';
  end case;
  update athlete_settings set notif_prefs = '{"challenge":false}'::jsonb || notif_prefs
    where user_id=auth.uid() returning notif_prefs->'challenge' = 'true'::jsonb into v_enabled;
  if not found then raise exception 'Profil bulunamadı'; end if;
  return v_enabled;
end;
$$;

create or replace function public.challenge_podium(p_group uuid)
returns table(week_start date, rank int, display_name text, steps bigint, is_me boolean)
language sql stable security definer set search_path = public
as $$
  with last_result as (
    select max(r.week_start) as monday from challenge_week_results r
    where r.group_id=p_group and r.rank=1 and exists (
      select 1 from challenge_members me where me.group_id=p_group and me.user_id=auth.uid()
        and me.share_consent_at is not null)
  )
  select r.week_start, r.rank::int, challenge_member_label(p_group,r.user_id), r.steps::bigint, r.user_id=auth.uid()
  from challenge_week_results r join last_result w on r.week_start=w.monday
  join challenge_members m on m.group_id=r.group_id and m.user_id=r.user_id and m.share_consent_at is not null
  where r.group_id=p_group and r.rank between 1 and 3 order by r.rank;
$$;

revoke all on function public.challenge_preview(text), public.challenge_enter(text,text,boolean), public.challenge_podium(uuid) from public, anon;
grant execute on function public.challenge_preview(text), public.challenge_enter(text,text,boolean), public.challenge_podium(uuid) to authenticated;
