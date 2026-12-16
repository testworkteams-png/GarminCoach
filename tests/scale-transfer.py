"""Gerçek hesap, dosya yükleme veya bağlantı kullanmadan aktarım kontrolü."""
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
import os
import runpy
import uuid

owner = str(uuid.uuid4())
db = MagicMock()
api = MagicMock()
with patch.dict("sys.modules", garminconnect=SimpleNamespace(Garmin=lambda *args: api),
                supabase=SimpleNamespace(Client=object, create_client=lambda *args: db)):
    job = runpy.run_path("scripts/sync_scale_to_garmin.py")
assert not job["confirmed"](None)
assert not job["confirmed"]({"success": False})
assert job["confirmed"](SimpleNamespace(status_code=204))
assert job["confirmed"]({"detailedImportResult": {"uploadId": 123, "successes": [{"internalId": 1}], "failures": []}})
assert job["confirmed"]({"detailedImportResult": {"uploadUuid": {"uuid": "u"}, "successes": [], "failures": []}})
assert not job["confirmed"]({"detailedImportResult": {"uploadId": 123, "successes": [], "failures": [{"messages": [{"content": "err"}]}]}})
assert not job["confirmed"]({"detailedImportResult": {}})
assert not job["confirmed"]({"success": True, "error": "fail"})
record = dict(user_id=owner, id="test", source="manual", weight_kg=70, measured_at="2025-01-01T00:00:00Z")
queue = db.table.return_value
for name in ("select","eq","in_","is_","order","update"):
    getattr(queue,name).return_value = queue
with patch.dict(os.environ, OWNER_USER_ID=owner, TARGET_USER_ID=owner, SUPABASE_URL="test",
                SUPABASE_SERVICE_ROLE_KEY="test", GARMIN_EMAIL="test", GARMIN_PASSWORD="test"):
    for result in (None, True):
        api.reset_mock()
        api.add_body_composition.return_value = result
        rows = [record,dict(record,source="health_connect"),dict(record,garmin_sync_error=job["UNCONFIRMED"])]
        queue.execute.side_effect = [SimpleNamespace(data=x) for x in [[],rows,[record],[record]]]
        assert job["main"]() == (0 if result else 1)
        api.add_body_composition.assert_called_once()
        assert queue.update.call_args.args[0].get("garmin_synced") is result
