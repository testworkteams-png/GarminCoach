#!/bin/sh
# Yalnızca ayrı Colima ortamı. Depodaki canlı proje bağlantısını ve cron SQL'lerini yükleme.
set -eu
repo=$(pwd)
cd "$HOME/.local/vitalarc/local"
grep -q '"project_id": "vitalarc-local"' supabase/config.jsonc
unset DOCKER_CONTEXT
export DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"
network=supabase_network_vitalarc-local

case "$1" in
  start)
    docker info >/dev/null 2>&1 || colima start
    docker network inspect "$network" >/dev/null 2>&1 ||
      docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 \
        --label com.supabase.cli.project=vitalarc-local "$network"
    supabase start -x logflare,vector,imgproxy,supavisor >/dev/null
    echo "Studio http://127.0.0.1:54323"
    ;;
  stop)
    supabase stop
    ;;
  test)
    curl --noproxy '*' -fsS --max-time 10 http://127.0.0.1:54323/ -o /dev/null
    docker exec -i supabase_db_vitalarc-local psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres <<SQL
begin;
create temp table local_flags(feature_flags jsonb);
grant insert, select on local_flags to authenticated;
create trigger check_flags before insert on local_flags for each row execute function public.guard_initial_fresh_beta();
set local role authenticated;
insert into local_flags values ('{"fresh_beta":true,"other":true}');
do \$\$
begin
  if (select feature_flags from local_flags) is distinct from '{"other":true}'::jsonb then
    raise exception 'Fresh yetki kontrolü başarısız';
  end if;
end
\$\$;
rollback;
SQL
    echo "Yerel Studio ve PostgreSQL Fresh yetki testi geçti."
    cd "$repo"
    python3 -B scripts/local/lab.py test
    ;;
  *) exit 2 ;;
esac
