-- engine v99: son bilinen Android sürümü (GitHub API başarısız/sınırlı olduğunda eski bilgi dönmesin)
alter table public.app_runtime_config add column if not exists latest_release jsonb;
grant select, insert, update on public.app_runtime_config to service_role;
