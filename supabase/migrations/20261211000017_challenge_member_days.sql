-- v302 — Mücadele sıralamasında bir kişiye dokununca bu haftanın günlük adımları.
-- Yalnız aynı grupta, adım paylaşımını onaylamış iki üye arasında; elle girilen adımlar sayılmaz (sıralamayla aynı kural).
create or replace function public.challenge_member_days(p_group uuid, p_ref uuid)
returns table (day_date date, day_steps bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start date := date_trunc('week', (now() at time zone 'Europe/Istanbul'))::date;
  v_user uuid;
begin
  if not exists (select 1 from challenge_members where group_id = p_group and user_id = auth.uid()
                 and share_consent_at is not null) then
    raise exception 'Günlük adımları görmek için adım paylaşımını onayla';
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
  from generate_series(v_start, v_start + 6, interval '1 day') d
  order by 1;
end;
$$;

revoke all on function public.challenge_member_days(uuid, uuid) from public, anon;
grant execute on function public.challenge_member_days(uuid, uuid) to authenticated;
