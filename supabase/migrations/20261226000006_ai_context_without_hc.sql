-- Bilinen başlangıç noktası olmayan eski hesaplara satır eklenmez.
-- Bir hesabın ilk Health Connect alımında satır silinir, yeniden oluşturulmaz.
create table public.ai_context_without_hc (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.ai_context_without_hc enable row level security;
revoke all on public.ai_context_without_hc from public, anon, authenticated, service_role;
grant select, delete on public.ai_context_without_hc to service_role;

create function public.init_ai_context_without_hc()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ai_context_without_hc (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function public.init_ai_context_without_hc() from public, anon, authenticated, service_role;
create trigger init_ai_context_without_hc after insert on auth.users
for each row execute function public.init_ai_context_without_hc();
