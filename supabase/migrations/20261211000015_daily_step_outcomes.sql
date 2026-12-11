-- v285 — "Bugün için 3 adım" günlük sonucu (haftalık özet bulgusunun veri tabanı).
-- İstemci (today-steps.js) kart her değiştiğinde günün satırını günceller; günün son yazımı o günün sonucudur.
-- train_status: done (hedef tamam), partial (0 < dk < hedef), none (hiç), rest (dinlenme günü, dk hedefi yok).
-- steps: kartta görünen adımlar [{ "id": "train|med|bp|sleep|walk|water", "done": bool }].
create table if not exists public.daily_step_outcomes (
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  train_goal_min smallint check (train_goal_min between 0 and 600),
  train_min smallint not null default 0 check (train_min between 0 and 1440),
  train_status text not null check (train_status in ('done', 'partial', 'none', 'rest')),
  readiness smallint check (readiness between 0 and 100),
  steps jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, log_date)
);

alter table public.daily_step_outcomes enable row level security;

drop policy if exists daily_step_outcomes_select_own on public.daily_step_outcomes;
create policy daily_step_outcomes_select_own on public.daily_step_outcomes
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists daily_step_outcomes_insert_own on public.daily_step_outcomes;
create policy daily_step_outcomes_insert_own on public.daily_step_outcomes
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists daily_step_outcomes_update_own on public.daily_step_outcomes;
create policy daily_step_outcomes_update_own on public.daily_step_outcomes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.daily_step_outcomes to authenticated;
grant select, insert, update, delete on public.daily_step_outcomes to service_role;
