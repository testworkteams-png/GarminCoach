import inspect
import math
import os
import sys
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set

from garminconnect import Garmin
from supabase import Client, create_client


def require_env(name: str) -> str:
    val = os.getenv(name, "").strip()
    if not val:
        raise RuntimeError(f"Gerekli ortam değişkeni eksik: {name}")
    return val


def to_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        num = float(val)
        return num if math.isfinite(num) else None
    except (TypeError, ValueError):
        return None


def to_int(val: Any) -> Optional[int]:
    if val is None or val == "":
        return None
    try:
        num = float(val)
        return int(round(num)) if math.isfinite(num) else None
    except (TypeError, ValueError):
        return None


def build_garmin_kwargs(api: Garmin, row: Dict[str, Any]) -> Dict[str, Any]:
    """Build add_body_composition arguments compatible with the installed garminconnect version."""
    weight = to_float(row.get("weight_kg"))
    if weight is None or weight <= 0:
        raise ValueError("Geçerli bir weight_kg değeri bulunamadı.")

    raw_ts = str(row.get("measured_at") or "").strip()
    if not raw_ts:
        raise ValueError("Ölçüm zamanı eksik")
    candidate_kwargs: Dict[str, Any] = {
        "timestamp": raw_ts,
        "weight": weight,
        "percent_fat": to_float(row.get("body_fat_pct")),
        "percent_hydration": to_float(row.get("body_water_pct")),
        "bone_mass": to_float(row.get("bone_mass_kg")),
        "muscle_mass": to_float(row.get("muscle_mass_kg")),
        "basal_met": to_int(row.get("bmr_kcal")),
        "metabolic_age": to_int(row.get("metabolic_age")),
        "visceral_fat_rating": to_float(row.get("visceral_fat")),
        "bmi": to_float(row.get("bmi")),
    }

    non_null = {k: v for k, v in candidate_kwargs.items() if v is not None}

    sig = inspect.signature(api.add_body_composition)
    accepts_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
    if accepts_var_kw:
        return non_null
    return {k: v for k, v in non_null.items() if k in sig.parameters}


DEFAULT_OWNER_USER_ID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f"


def get_disabled_auto_sync_users(supabase: Client, owner_user_id: str) -> Set[str]:
    resp = supabase.table("user_settings").select("user_id, garmin_auto_sync_scale").eq("user_id", owner_user_id).execute()
    disabled: Set[str] = set()
    for row in resp.data or []:
        if row.get("garmin_auto_sync_scale") is False and row.get("user_id"):
            disabled.add(str(row["user_id"]))
    return disabled


UNCONFIRMED = "Teslim doğrulanamadı. Tekrar göndermeden önce Garmin Connect kaydını kontrol et."


def confirmed(result: Any) -> bool:
    if isinstance(result, dict):
        if result.get("error"):
            return False
        if result.get("success") is True:
            return True
        imp = result.get("detailedImportResult")
        if isinstance(imp, dict):
            return not imp.get("failures") and bool(
                imp.get("successes") or imp.get("uploadId") or imp.get("uploadUuid")
            )
        return False
    return result is True or 200 <= (getattr(result, "status_code", None) or 0) < 300


def main() -> int:
    try:
        supabase_url = require_env("SUPABASE_URL")
        supabase_key = require_env("SUPABASE_SERVICE_ROLE_KEY")
        garmin_email = require_env("GARMIN_EMAIL")
        garmin_password = require_env("GARMIN_PASSWORD")
    except RuntimeError as exc:
        print(f"[HATA] {exc}", file=sys.stderr)
        return 1

    supabase = create_client(supabase_url, supabase_key)
    # v168 — GARMIN_EMAIL/GARMIN_PASSWORD hesap sahibinin Garmin hesabıdır. Bu yüzden yalnızca sahibin
    # tartı ölçümleri aktarılır; başka kullanıcının ölçümü asla bu hesaba yazılmaz (önceden tek kullanıcı
    # bekliyorsa hangi kullanıcı olduğuna bakılmadan aktarılıyordu).
    owner_user_id = os.getenv("OWNER_USER_ID", "").strip() or DEFAULT_OWNER_USER_ID
    target_user_id = os.getenv("TARGET_USER_ID", "").strip() or owner_user_id
    try:
        target_user_id = str(uuid.UUID(target_user_id))
        owner_user_id = str(uuid.UUID(owner_user_id))
    except ValueError:
        print("[HATA] Geçersiz TARGET_USER_ID / OWNER_USER_ID UUID formatı.", file=sys.stderr)
        return 1
    if target_user_id != owner_user_id:
        print(
            "[HATA] Güvenlik gereği yalnızca hesap sahibinin ölçümleri sahibin Garmin hesabına aktarılabilir.",
            file=sys.stderr,
        )
        return 1

    disabled_users = get_disabled_auto_sync_users(supabase, owner_user_id)

    query = (
        supabase.table("body_composition")
        .select("*")
        .eq("garmin_synced", False)
        .in_("source", ["manual", "screenshot_ai"])
    )
    if target_user_id:
        query = query.eq("user_id", target_user_id)
    pending_resp = query.order("measured_at", desc=False).execute()
    all_pending: List[Dict[str, Any]] = pending_resp.data or []
    eligible = [
        r for r in all_pending
        if r.get("source") in ("manual", "screenshot_ai") and r.get("user_id") == owner_user_id
        and owner_user_id not in disabled_users and r.get("garmin_sync_error") != UNCONFIRMED
    ]

    if not eligible:
        print(
            f"Aktarılacak uygun kayıt yok (toplam bekleyen={len(all_pending)}, otomatik senkronu kapatan={len(disabled_users)})."
        )
        return 0

    print(f"Toplam {len(eligible)} kayıt Garmin Connect'e aktarılacak...")
    api = Garmin(garmin_email, garmin_password)
    try:
        api.login()
    except Exception as exc:
        err_msg = "Garmin Connect girişi doğrulanamadı."
        print(f"[HATA] {err_msg}", file=sys.stderr)
        try:
            row_ids = [r["id"] for r in eligible if r.get("id") is not None]
            if row_ids:
                supabase.table("body_composition").update({"garmin_sync_error": err_msg}).in_("id", row_ids).execute()
        except Exception as db_exc:
            print(f"[WARN] Giriş hatası DB'ye yazılamadı: {type(db_exc).__name__}", file=sys.stderr)
        return 1

    success_count = 0
    error_count = 0

    for row in eligible:
        rec_id = row["id"]
        try:
            kwargs = build_garmin_kwargs(api, row)
            # Gönderimden sonra bağlantı koparsa sonraki iş aynı ölçümü tekrar göndermesin.
            claim = supabase.table("body_composition").update({"garmin_sync_error": UNCONFIRMED}).eq(
                "id", rec_id
            ).eq("user_id", owner_user_id).eq("garmin_synced", False)
            previous = row.get("garmin_sync_error")
            claim = claim.is_("garmin_sync_error", "null") if previous is None else claim.eq("garmin_sync_error", previous)
            if not claim.execute().data:
                raise RuntimeError("Kayıt değişti")
            if not confirmed(api.add_body_composition(**kwargs)):
                raise RuntimeError("Yanıt belirsiz")
            updated = supabase.table("body_composition").update({
                "garmin_synced": True,
                "garmin_synced_at": datetime.now(timezone.utc).isoformat(),
                "garmin_sync_error": None,
            }).eq("id", rec_id).eq("user_id", owner_user_id).execute()
            if not updated.data:
                raise RuntimeError("Durum yazılamadı")
            success_count += 1
        except Exception as exc:
            error_count += 1
            print(f"[HATA] Aktarım doğrulanamadı ({type(exc).__name__}).", file=sys.stderr)

    print(f"Tamamlandı -> Başarılı: {success_count}, Hatalı: {error_count}")
    return 0 if error_count == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
