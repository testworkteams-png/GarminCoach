-- Yaş beyanı yapay zekâ izninden bağımsızdır. Doğum tarihi zorunlu değildir.
alter table public.athlete_settings
  add column adult_confirmed boolean not null default false;
