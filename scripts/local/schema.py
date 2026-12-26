"""Yalnız incelenmiş yerel geçmiş. Zamanlayıcıları ve dış istekleri taşıma."""
from pathlib import Path
import re

def schema():
    yield Path("scripts/local/legacy.sql").read_text()
    for path in sorted(Path("supabase/migrations").glob("*.sql")):
        version = path.name[:14]
        if version > "20261226000007":
            raise SystemExit(f"Yeni SQL yerel kullanım için incelenmeli: {path.name}")
        if version in {"20261124000004", "20261207000005", "20261207000007", "20261209000023",
                       "20261210000007", "20261211000002", "20261211000010", "20261211000012"}:
            continue
        sql = path.read_text()
        if version == "20261124000001":
            sql = sql.split("-- 9. Update Cron schedules")[0]
        if version == "20261201000000":
            sql = sql.split("SELECT cron.alter_job")[0]
        if version == "20261206000002":
            sql = sql.split("-- Item #1: Attach")[0] + sql[sql.index("-- Item #2: Revocable"):].split("-- Item #7: Weekly")[0]
        if re.search(r"cron\.(?:alter_job|schedule|unschedule)|net\.http_|\.supabase\.co\b|^\\", sql, re.I | re.M):
            raise SystemExit(f"Dış bağlantı veya zamanlayıcı: {path.name}")
        yield f"\\echo {path.name}\n{sql}\n"

    yield """alter table public.user_integrations add column if not exists garmin_bearer_token text,
      add column if not exists garmin_bearer_expires_at timestamptz;\n"""

if __name__ == "__main__":
    print("begin;")
    print("".join(schema()))
    print("rollback;")
