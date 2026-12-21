-- Rövanş başlatırken süresi dolmuş tur bitirilirken 'DELETE requires a WHERE clause' hatası:
-- PostgREST bağlantısında pg-safeupdate yüklü; geçici tabloyu temizleyen DELETE'e WHERE eklenir.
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
  delete from _tmp_finish_board where true;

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
