-- web v260 + engine v108 — Hedef değişikliği: haftada en fazla 2 (Pazartesi 00:00 TR'de yenilenir), üyelere bildirim.
-- Değiştirme ve bildirim tek sunucu işlemi: istemci yalnız motorun challengeSetGoal eylemini çağırır.
alter table public.challenge_groups
  add column if not exists goal_week date,
  add column if not exists goal_changes int not null default 0;

drop function if exists public.challenge_set_goal(uuid, int);

create or replace function public.challenge_goal_change_record(p_owner uuid, p_group uuid, p_goal int)
returns table (old_goal int, new_goal int, owner_name text, group_name text, changes_left int, notify_users uuid[])
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week date := date_trunc('week', now() at time zone 'Europe/Istanbul')::date;
  v_goal int := (round(coalesce(p_goal, 0) / 1000.0) * 1000)::int;
  g record;
  v_used int;
begin
  select * into g from challenge_groups where id = p_group for update;
  if g.id is null or g.owner_id is distinct from p_owner then
    raise exception 'Bunu yalnız grubun kurucusu yapabilir';
  end if;
  if v_goal < 10000 or v_goal > 300000 then
    raise exception 'Hedef 10.000 ile 300.000 adım arasında olmalı';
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
                   where m.group_id = p_group and m.user_id <> p_owner and m.share_consent_at is not null), '{}');
end;
$$;
revoke all on function public.challenge_goal_change_record(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.challenge_goal_change_record(uuid, uuid, int) to service_role;

drop function if exists public.challenge_my_group();
create function public.challenge_my_group()
returns table (group_id uuid, name text, invite_code text, member_count int, is_owner boolean, consented boolean,
               weekly_goal int, goal_changes_left int)
language sql
security definer
set search_path = public
stable
as $$
  select g.id, g.name, g.invite_code,
         (select count(*)::int from challenge_members m2 where m2.group_id = g.id),
         g.owner_id = auth.uid(),
         m.share_consent_at is not null,
         g.weekly_goal,
         2 - case when g.goal_week = date_trunc('week', now() at time zone 'Europe/Istanbul')::date then g.goal_changes else 0 end
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
  limit 1;
$$;
revoke all on function public.challenge_my_group() from public, anon;
grant execute on function public.challenge_my_group() to authenticated;
