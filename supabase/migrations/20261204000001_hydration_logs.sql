create table if not exists public.hydration_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null default ((now() at time zone 'Europe/Istanbul')::date),
  amount_ml integer not null check (amount_ml > 0 and amount_ml <= 5000),
  activity_id bigint,
  source text not null default 'app' check (source in ('app', 'notif_action')),
  created_at timestamptz not null default now()
);

create index if not exists idx_hydration_logs_user_date
  on public.hydration_logs (user_id, log_date desc);

alter table public.hydration_logs enable row level security;

revoke all on public.hydration_logs from anon;
grant select, insert, delete on public.hydration_logs to authenticated;

create policy "hydration_logs_select_own"
  on public.hydration_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "hydration_logs_insert_own"
  on public.hydration_logs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "hydration_logs_delete_own"
  on public.hydration_logs for delete
  to authenticated
  using ((select auth.uid()) = user_id);
