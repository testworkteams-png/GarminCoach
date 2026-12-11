import base64
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

DEFAULT_GARMIN_BASE = "https://personal.connectapi.garmin.com"
FRESH_THRESHOLD_SEC = 14 * 3600
WARN_SILENT_THRESHOLD_SEC = 2 * 3600


def require_env(name: str) -> str:
    val = os.getenv(name, "").strip()
    if not val:
        raise RuntimeError(f"Gerekli ortam değişkeni eksik: {name}")
    return val


ALLOWED_GARMIN_HOSTS = {"personal.connectapi.garmin.com", "connectapi.garmin.com"}


def is_allowed_garmin_base(raw_url: str) -> str:
    cleaned = (raw_url or "").strip().rstrip("/")
    if not cleaned:
        return DEFAULT_GARMIN_BASE
    try:
        parsed = urllib.parse.urlparse(cleaned)
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme == "https"
            and parsed.port is None
            and not parsed.username
            and not parsed.password
            and parsed.path in ("", "/")
            and not parsed.query
            and not parsed.fragment
            and host in ALLOWED_GARMIN_HOSTS
        ):
            return f"https://{host}"
    except Exception:
        pass
    return DEFAULT_GARMIN_BASE


def parse_iso_dt(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def parse_jwt_exp(token: str) -> Optional[datetime]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        b64 = parts[1].replace("-", "+").replace("_", "/")
        b64 += "=" * ((4 - len(b64) % 4) % 4)
        payload = json.loads(base64.b64decode(b64).decode("utf-8"))
        exp = payload.get("exp")
        if isinstance(exp, (int, float)) and exp > 0:
            return datetime.fromtimestamp(float(exp), tz=timezone.utc)
    except Exception:
        return None
    return None


def supabase_request(
    supabase_url: str,
    service_key: str,
    method: str,
    path: str,
    payload: Optional[Dict[str, Any]] = None,
) -> Any:
    url = f"{supabase_url.rstrip('/')}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Accept": "application/json",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
        if method.upper() in ("PATCH", "PUT"):
            headers["Prefer"] = "return=minimal"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8").strip()
        return json.loads(raw) if raw else None


def exchange_garmin_token(base_url: str, garmin_key: str) -> str:
    url = f"{base_url}/personalapitoken-service/personal-api/personal-api-key/token"
    delays = [0.0, 2.0, 5.0, 10.0, 18.0]
    last_err: Optional[Exception] = None

    for idx, delay in enumerate(delays):
        if delay > 0:
            time.sleep(delay)
        req = urllib.request.Request(
            url,
            data=b"",
            headers={
                "Authorization": f"ApiKey {garmin_key}",
                "Accept": "text/plain",
                "User-Agent": "GarminCoachApp/1.0",
                "Content-Length": "0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                token = resp.read().decode("utf-8").strip()
                if not token or token.count(".") != 2:
                    raise RuntimeError("Garmin token yanıtı geçersiz veya boş geldi.")
                return token
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace").strip()
            ray = exc.headers.get("cf-ray") or "-"
            diag = body or f"ct={exc.headers.get('content-type') or '-'}, ray={ray}"
            err = RuntimeError(f"Garmin Token HTTP {exc.code} ({idx + 1}/{len(delays)}): {diag[:180]}")
            last_err = err
            if exc.code not in (429, 500, 502, 503, 504) or idx == len(delays) - 1:
                raise err from exc
        except Exception as exc:
            last_err = exc
            if idx == len(delays) - 1:
                raise RuntimeError(f"Garmin Token ağ hatası: {type(exc).__name__}") from exc

    raise last_err or RuntimeError("Garmin Token değişimi başarısız.")


def main() -> int:
    supabase_url = require_env("SUPABASE_URL")
    service_key = require_env("SUPABASE_SERVICE_ROLE_KEY")
    force_refresh = os.getenv("FORCE_REFRESH", "").strip().lower() in ("1", "true", "yes")

    raw_rows = supabase_request(
        supabase_url,
        service_key,
        "POST",
        "/rest/v1/rpc/get_user_integration_secrets",
        {"p_user_id": None},
    )
    if not isinstance(raw_rows, list):
        raise RuntimeError(f"get_user_integration_secrets beklenmeyen yanıt tipi: {type(raw_rows).__name__}")
    rows: List[Dict[str, Any]] = raw_rows

    processed = 0
    ok_count = 0
    fail_count = 0

    for row in rows:
        uid = str(row.get("user_id") or "").strip()
        garmin_key = str(row.get("garmin_api_key") or "").strip()
        if not uid or not garmin_key.startswith("GCDC_"):
            continue

        processed += 1
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        exp_dt = parse_iso_dt(row.get("garmin_bearer_expires_at"))

        if not force_refresh and exp_dt is not None and (exp_dt - now).total_seconds() > FRESH_THRESHOLD_SEC:
            print(f"[SKIP] user={uid[:8]}... already fresh (expires={exp_dt.isoformat()})")
            ok_count += 1
            continue

        base_url = is_allowed_garmin_base(str(row.get("garmin_api_base_url") or ""))
        try:
            bearer = exchange_garmin_token(base_url, garmin_key)
            jwt_exp = parse_jwt_exp(bearer)
            min_exp = now + timedelta(minutes=30)
            max_exp = now + timedelta(hours=22)
            target_exp = (jwt_exp - timedelta(minutes=10)) if jwt_exp else (now + timedelta(hours=20))
            safe_exp = max(min_exp, min(target_exp, max_exp))
            safe_exp_iso = safe_exp.isoformat()

            supabase_request(
                supabase_url,
                service_key,
                "PATCH",
                f"/rest/v1/user_integrations?user_id=eq.{urllib.parse.quote(uid)}",
                {
                    "garmin_bearer_token": bearer,
                    "garmin_bearer_expires_at": safe_exp_iso,
                    "connection_status": "CONNECTED",
                    "last_error": None,
                    "last_tested_at": now_iso,
                    "updated_at": now_iso,
                },
            )
            print(f"[OK] user={uid[:8]}... token refreshed (expires={safe_exp_iso})")
            ok_count += 1
        except Exception as exc:
            fail_count += 1
            err_msg = str(exc)[:220]
            print(f"[FAIL] user={uid[:8]}... {err_msg}", file=sys.stderr)
            remaining_sec = (exp_dt - now).total_seconds() if exp_dt is not None else -1.0
            if remaining_sec > WARN_SILENT_THRESHOLD_SEC:
                print(
                    f"[INFO] user={uid[:8]}... existing token still valid for {remaining_sec / 3600:.1f}h; keeping CONNECTED status and triggering fallback retry.",
                    file=sys.stderr,
                )
            else:
                try:
                    supabase_request(
                        supabase_url,
                        service_key,
                        "PATCH",
                        f"/rest/v1/user_integrations?user_id=eq.{urllib.parse.quote(uid)}",
                        {
                            "last_error": err_msg,
                            "updated_at": now_iso,
                        },
                    )
                except Exception as patch_exc:
                    print(f"[WARN] user={uid[:8]}... error update failed: {type(patch_exc).__name__}", file=sys.stderr)

    if processed == 0:
        print("[WARN] Kayıtlı GCDC_ Garmin API anahtarı bulunamadı; atlandı.")
        return 0

    print(f"Özet: processed={processed}, ok={ok_count}, fail={fail_count}")
    # Bir kullanıcı bile başarısızsa 1: workflow yedek denemeyi başlatır (taze token'lar orada SKIP edilir).
    return 1 if fail_count > 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
