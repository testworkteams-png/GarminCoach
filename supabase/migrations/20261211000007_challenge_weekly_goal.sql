-- web v259 — Mücadele: grup başına haftalık adım hedefi (pistte bir tur); yalnız kurucu değiştirir.
alter table public.challenge_groups
  add column if not exists weekly_goal int not null default 70000
  check (weekly_goal between 10000 and 300000);

drop function if exists public.challenge_my_group();
create function public.challenge_my_group()
returns table (group_id uuid, name text, invite_code text, member_count int, is_owner boolean, consented boolean, weekly_goal int)
language sql
security definer
set search_path = public
stable
as $$
  select g.id, g.name, g.invite_code,
         (select count(*)::int from challenge_members m2 where m2.group_id = g.id),
         g.owner_id = auth.uid(),
         m.share_consent_at is not null,
         g.weekly_goal
  from challenge_members m
  join challenge_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
  limit 1;
$$;
revoke all on function public.challenge_my_group() from public, anon;
grant execute on function public.challenge_my_group() to authenticated;

create or replace function public.challenge_set_goal(p_group uuid, p_goal int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform challenge_assert_owner(p_group);
  if p_goal is null or p_goal < 10000 or p_goal > 300000 then
    raise exception 'Hedef 10.000 ile 300.000 adım arasında olmalı';
  end if;
  update challenge_groups set weekly_goal = (round(p_goal / 1000.0) * 1000)::int where id = p_group;
end;
$$;
revoke all on function public.challenge_set_goal(uuid, int) from public, anon;
grant execute on function public.challenge_set_goal(uuid, int) to authenticated;
