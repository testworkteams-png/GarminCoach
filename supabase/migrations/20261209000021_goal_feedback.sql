-- Kişiselleştirme Faz 4 (web v205) — hedef memnuniyeti + yönetim panelinde kullanıcı hedefleri.
-- Anket (athlete_settings.onboarding_survey.at) doldurulduktan 14 gün sonra ana ekranda tek soru sorulur:
-- "VitalArc'ın önerileri hedeflerine yardımcı oldu mu?" (1–5) + isteğe bağlı yorum. Her anket turu (survey_at)
-- için en çok bir cevap; kullanıcı anketi yeniden yaparsa 14 gün sonra yeniden sorulur.
create table if not exists public.goal_feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  survey_at timestamptz not null,
  goals text[] not null default '{}',
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, survey_at)
);
create index if not exists goal_feedback_created_idx on public.goal_feedback (created_at desc);

alter table public.goal_feedback enable row level security;
drop policy if exists goal_feedback_own_select on public.goal_feedback;
create policy goal_feedback_own_select on public.goal_feedback
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists goal_feedback_own_insert on public.goal_feedback;
create policy goal_feedback_own_insert on public.goal_feedback
  for insert to authenticated with check (user_id = (select auth.uid()));
grant select, insert on public.goal_feedback to authenticated;
grant select, insert, update, delete on public.goal_feedback to service_role;

-- Yönetici özeti: hedef dağılımı (herhangi / ana hedef), hedef başına memnuniyet, soru sırası gelenler,
-- kullanıcı başına hedefler + son cevap.
create or replace function public.admin_goal_overview()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not public.is_admin_caller() then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.' using errcode = '42501';
  end if;
  with u as (
    select
      s.user_id,
      coalesce(nullif(btrim(s.display_name), ''), 'Adsız') as name,
      s.onboarding_survey as sv,
      case when jsonb_typeof(s.onboarding_survey -> 'goals') = 'array'
        then array(select jsonb_array_elements_text(s.onboarding_survey -> 'goals'))
        else '{}'::text[] end as goals,
      nullif(s.onboarding_survey ->> 'at', '')::timestamptz as survey_at,
      s.onboarding_survey ->> 'tone' as tone
    from public.athlete_settings s
    where coalesce(s.role, 'user') <> 'admin' or s.user_id = (select auth.uid())
  ),
  last_fb as (
    select distinct on (f.user_id) f.user_id, f.rating, f.comment, f.created_at, f.survey_at
    from public.goal_feedback f
    order by f.user_id, f.created_at desc
  ),
  per_goal as (
    select g.goal,
      count(*) as users,
      count(*) filter (where g.ord = 1) as primary_users,
      round(avg(f.rating)::numeric, 2) as avg_rating,
      count(f.rating) as ratings
    from u
    cross join lateral unnest(u.goals) with ordinality as g(goal, ord)
    left join public.goal_feedback f on f.user_id = u.user_id and f.survey_at = u.survey_at
    group by g.goal
  )
  select jsonb_build_object(
    'users_total', (select count(*) from u),
    'surveyed', (select count(*) from u where u.sv is not null),
    'with_goals', (select count(*) from u where cardinality(u.goals) > 0),
    'due', (select count(*) from u where u.survey_at is not null and u.survey_at <= now() - interval '14 days'),
    'answered', (select count(*) from public.goal_feedback),
    'avg_rating', (select round(avg(rating)::numeric, 2) from public.goal_feedback),
    'rating_dist', (select coalesce(jsonb_object_agg(r, n), '{}'::jsonb)
                    from (select rating::text as r, count(*) as n from public.goal_feedback group by rating) d),
    'per_goal', coalesce((select jsonb_agg(to_jsonb(p) order by p.users desc) from per_goal p), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', u.user_id, 'name', u.name, 'goals', to_jsonb(u.goals), 'tone', u.tone,
        'survey_at', u.survey_at,
        'rating', lf.rating, 'comment', lf.comment, 'feedback_at', lf.created_at
      ) order by u.survey_at desc nulls last)
      from u left join last_fb lf on lf.user_id = u.user_id
      where u.sv is not null
    ), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_goal_overview() from public, anon;
grant execute on function public.admin_goal_overview() to authenticated, service_role;
