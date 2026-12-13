-- Yalnız kullanıcı tarafından işaretlenen saatler. Diğer saatlerde mevcut doz geçerlidir.
alter table public.medications add column if not exists half_tablet_times text[] not null default '{}';
