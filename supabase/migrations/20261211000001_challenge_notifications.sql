-- web v242 / engine v104 — Mücadele bildirimleri.
-- 1) Pazartesi sabahı geçen haftanın sonucu (kazanan + kendi sıran), 2) gün içinde biri seni geçince (günde en çok bir kez).
-- Bildirim yalnız kullanıcının ilk grubu için gider (ekran da yalnız ilk grubu gösterir). Ad = profil adının ilk kelimesi.
-- Tercih: athlete_settings.notif_prefs.challenge = false → push yok, kayıt kutuda kalır.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'MORNING_REPORT','WORKOUT_REPORT','WEEKLY_CEO','MONTHLY_CEO','HEALTH_ALERT','AI_INSIGHT','APP_UPDATE',
  'ADMIN_ALERT','BP_READING','BODY_READING','CHALLENGE'
]));

alter table public.challenge_members add column if not exists last_rank int;
alter table public.challenge_members add column if not exists overtake_notified_on date;

-- Bir haftanın (Pzt–Paz) grup sıralamaları; yalnız sunucu (service_role) çağırır.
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
  where s.deletion_requested_at is null and coalesce(s.is_active, true);
$$;

revoke all on function public.challenge_week_board(date) from public, anon, authenticated;
grant execute on function public.challenge_week_board(date) to service_role;
