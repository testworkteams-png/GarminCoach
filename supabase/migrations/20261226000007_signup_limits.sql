-- Kodsuz kayıt için sayaç. Anahtar, IP ya da e-postanın gizli değerle alınmış özetidir. Kayıtlar bir gün sonra silinir.
-- Geri alma: drop function public.signup_attempt(text, integer, integer); drop table public.signup_attempts;
create table public.signup_attempts (
  key_hash text primary key,
  attempts integer not null,
  window_start timestamptz not null default now()
);
create index signup_attempts_window_idx on public.signup_attempts (window_start);
alter table public.signup_attempts enable row level security;
revoke all on public.signup_attempts from anon, authenticated;
grant select, insert, update, delete on public.signup_attempts to service_role;

-- Denemeyi atomik sayar. Sınır aşılmadıysa true döner.
create function public.signup_attempt(p_key text, p_limit integer, p_minutes integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_attempts integer;
begin
  delete from public.signup_attempts where window_start < now() - interval '1 day';
  insert into public.signup_attempts as s (key_hash, attempts) values (p_key, 1)
  on conflict (key_hash) do update set
    attempts = case when s.window_start < now() - make_interval(mins => p_minutes) then 1 else s.attempts + 1 end,
    window_start = case when s.window_start < now() - make_interval(mins => p_minutes) then now() else s.window_start end
  returning s.attempts into v_attempts;
  return v_attempts <= p_limit;
end;
$$;
revoke all on function public.signup_attempt(text, integer, integer) from public, anon, authenticated;
grant execute on function public.signup_attempt(text, integer, integer) to service_role;
