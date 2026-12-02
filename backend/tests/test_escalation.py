"""
tests/test_escalation.py

Unit and integration tests for Step 7: Family Alerts & Escalation.
Uses pytest + mongomock + FakeProvider (no real MongoDB or Twilio calls).

RUN TESTS:
    .\\venv\\Scripts\\python.exe -m pytest tests/test_escalation.py -v
"""
import os
import sys
import pytest
from datetime import datetime, timezone, timedelta
from bson import ObjectId

os.environ["SCHEDULER_ENABLED"] = "false"
os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("APP_TIMEZONE", "Asia/Kolkata")
os.environ.setdefault("MISSED_AFTER_MINUTES", "5")
os.environ.setdefault("ESCALATION_MAX_DELAY_MINUTES", "30")
os.environ.setdefault("ESCALATION_STEP_MINUTES", "5")
os.environ.setdefault("MAX_ALERT_ATTEMPTS", "2")
os.environ.setdefault("MAX_ALERTS_PER_USER_PER_DAY", "12")
os.environ.setdefault("DEFAULT_COUNTRY_CODE", "+91")
os.environ["ALERT_PROVIDER"] = "log"
os.environ["ALERT_CHANNELS"] = "sms"
os.environ["ALERT_INCLUDE_MEDICINE_NAME"] = "false"
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ.setdefault("JWT_SECRET_KEY", "test-jwt-secret")

import mongomock


class FakeProvider:
    """In-memory notification provider that records calls and can simulate failures."""

    name = "fake"

    def __init__(self, fail=False, fail_times=0):
        self.calls = []
        self.fail = fail
        self.fail_times = fail_times
        self._attempt_count = 0

    def _handle(self, channel, to, text):
        self._attempt_count += 1
        self.calls.append({"channel": channel, "to": to, "text": text})
        if self.fail or (self.fail_times > 0 and self._attempt_count <= self.fail_times):
            return {"ok": False, "sid": None, "error": "simulated network failure"}
        return {"ok": True, "sid": f"fake-{len(self.calls)}", "error": None}

    def send_sms(self, to, text):
        return self._handle("sms", to, text)

    def send_voice(self, to, text):
        return self._handle("voice", to, text)


@pytest.fixture
def mongo_client():
    client = mongomock.MongoClient()
    yield client
    client.close()


@pytest.fixture
def app(mongo_client, monkeypatch):
    import pymongo
    monkeypatch.setattr(pymongo, "MongoClient", lambda *a, **kw: mongo_client)

    for mod in list(sys.modules.keys()):
        if mod.startswith("app"):
            del sys.modules[mod]

    from app import create_app, extensions
    extensions.mongo.client = mongo_client
    extensions.mongo.db = mongo_client["thunai_test_esc"]

    application = create_app(
        {
            "TESTING": True,
            "DB_NAME": "thunai_test_esc",
            "ALERT_PROVIDER": "log",
            "ALERT_CHANNELS": ["sms"],
            "ESCALATION_STEP_MINUTES": 5,
            "MAX_ALERT_ATTEMPTS": 2,
            "MAX_ALERTS_PER_USER_PER_DAY": 12,
            "DEFAULT_COUNTRY_CODE": "+91",
            "ALERT_INCLUDE_MEDICINE_NAME": False,
        }
    )
    with application.app_context():
        from app.models.alert_log import create_alert_log_indexes
        from app.models.dose_log import create_dose_log_indexes
        create_alert_log_indexes()
        create_dose_log_indexes()

    yield application
    mongo_client.drop_database("thunai_test_esc")


@pytest.fixture
def ctx(app):
    with app.app_context():
        yield app


def _make_user(name="Ramesh Kumar", email="ramesh@example.com"):
    from app.models.user import get_users_collection
    now = datetime.now(timezone.utc)
    doc = {
        "_id": ObjectId(),
        "name": name,
        "email": email.lower(),
        "password_hash": "hashed",
        "role": "user",
        "created_at": now,
        "updated_at": now,
    }
    get_users_collection().insert_one(doc)
    return doc


def _make_contact(
    user_id,
    name="Priya",
    phone="9876543210",
    relationship="daughter",
    priority=1,
    notify_on_missed=True,
    consent_confirmed=True,
    created_at=None,
):
    from app.models.contact import get_contacts_collection
    now = created_at or datetime.now(timezone.utc)
    doc = {
        "_id": ObjectId(),
        "user_id": str(user_id),
        "name": name,
        "phone": phone,
        "relationship": relationship,
        "priority": priority,
        "notify_on_missed": notify_on_missed,
        "consent_confirmed": consent_confirmed,
        "consent_at": now if consent_confirmed else None,
        "created_at": now,
        "updated_at": now,
    }
    get_contacts_collection().insert_one(doc)
    return doc


def _make_dose(
    user_id,
    scheduled_at=None,
    status="missed",
    escalation_status="pending",
    escalation_level=0,
    next_escalation_at=None,
    med_name="Metformin",
):
    from app.models.dose_log import get_dose_logs_collection
    now = datetime.now(timezone.utc)
    sched = scheduled_at or (now - timedelta(minutes=10))
    doc = {
        "_id": ObjectId(),
        "user_id": str(user_id),
        "medicine_id": str(ObjectId()),
        "scheduled_date": sched.strftime("%Y-%m-%d"),
        "scheduled_time": "08:00",
        "scheduled_at": sched,
        "status": status,
        "taken_at": None,
        "was_late": False,
        "stock_decremented": False,
        "missed_at": now if status == "missed" else None,
        "escalation_status": escalation_status,
        "escalation_level": escalation_level,
        "last_escalated_at": None,
        "next_escalation_at": next_escalation_at,
        "lease_until": None,
        "medicine_snapshot": {
            "name": med_name,
            "dosage": "500 mg",
            "pills_per_dose": 1,
            "food_instruction": "any",
        },
        "created_at": now,
        "updated_at": now,
    }
    get_dose_logs_collection().insert_one(doc)
    return doc


# ── 1. Escalation flow tests ──────────────────────────────────────────────────

class TestEscalationFlow:

    def test_primary_alerted_when_dose_becomes_missed(self, ctx, monkeypatch):
        from app.schedulers.reminder_scheduler import run_tick
        from app.models.dose_log import get_dose_logs_collection
        from app.models.alert_log import get_alert_logs_collection

        fake = FakeProvider()
        monkeypatch.setattr("app.services.notification_service.get_alert_provider", lambda: fake)
        monkeypatch.setattr("app.services.escalation_service.get_alert_provider", lambda: fake)

        user = _make_user("Ramesh Kumar")
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)
        _make_contact(uid, name="Arun", phone="9876500000", priority=2)

        t0 = datetime(2026, 5, 1, 3, 0, 0, tzinfo=timezone.utc)  # 08:30 IST
        dose = _make_dose(
            uid,
            scheduled_at=t0 - timedelta(minutes=10),
            status="pending",
            escalation_status="none",
        )

        res = run_tick(now=t0)
        assert res["marked_missed"] == 1
        assert res["escalations"]["alerts_sent"] == 1
        assert len(fake.calls) == 1
        assert fake.calls[0]["to"] == "+919876543210"

        updated = get_dose_logs_collection().find_one({"_id": dose["_id"]})
        assert updated["status"] == "missed"
        assert updated["escalation_status"] == "in_progress"
        assert updated["escalation_level"] == 1

        alerts = list(get_alert_logs_collection().find({"user_id": uid}))
        assert len(alerts) == 1
        assert alerts[0]["status"] == "sent"
        assert alerts[0]["level"] == 1
        assert alerts[0]["contact_name"] == "Priya"
        assert alerts[0]["phone_masked"] == "*********3210"

    def test_secondary_not_alerted_before_step_delay_and_alerted_after(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.dose_log import get_dose_logs_collection

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)
        _make_contact(uid, name="Arun", phone="9876500000", priority=2)

        t0 = datetime(2026, 5, 1, 3, 0, 0, tzinfo=timezone.utc)
        dose = _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10))

        # Level 1 sent immediately
        res1 = process_escalations(now=t0, provider=fake)
        assert res1["alerts_sent"] == 1
        assert len(fake.calls) == 1
        assert fake.calls[0]["to"] == "+919876543210"

        # Before ESCALATION_STEP_MINUTES (4 min later < 5 min) -> secondary NOT alerted
        res2 = process_escalations(now=t0 + timedelta(minutes=4), provider=fake)
        assert res2["alerts_sent"] == 0
        assert len(fake.calls) == 1

        # After ESCALATION_STEP_MINUTES (5 min later) -> secondary IS alerted
        res3 = process_escalations(now=t0 + timedelta(minutes=5), provider=fake)
        assert res3["alerts_sent"] == 1
        assert len(fake.calls) == 2
        assert fake.calls[1]["to"] == "+919876500000"

        updated = get_dose_logs_collection().find_one({"_id": dose["_id"]})
        assert updated["escalation_status"] == "completed"
        assert updated["escalation_level"] == 2

    def test_late_take_between_levels_cancels_rest(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.dose_log import mark_dose_taken, get_dose_logs_collection

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)
        _make_contact(uid, name="Arun", phone="9876500000", priority=2)

        t0 = datetime(2026, 5, 1, 3, 0, 0, tzinfo=timezone.utc)
        dose = _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10))

        # Level 1 fires
        process_escalations(now=t0, provider=fake)
        assert len(fake.calls) == 1

        # User takes dose late while escalation_status == "in_progress"
        taken = mark_dose_taken(str(dose["_id"]), uid, t0 + timedelta(minutes=2), was_late=True)
        assert taken["status"] == "taken"
        assert taken["escalation_status"] == "cancelled"

        # After step delay, secondary is NEVER alerted
        res = process_escalations(now=t0 + timedelta(minutes=10), provider=fake)
        assert res["alerts_sent"] == 0
        assert len(fake.calls) == 1

        final_doc = get_dose_logs_collection().find_one({"_id": dose["_id"]})
        assert final_doc["escalation_status"] == "cancelled"

    def test_idempotent_second_run_sends_nothing(self, ctx):
        from app.services.escalation_service import process_escalations

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)

        t0 = datetime(2026, 5, 1, 3, 0, 0, tzinfo=timezone.utc)
        _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10))

        r1 = process_escalations(now=t0, provider=fake)
        r2 = process_escalations(now=t0, provider=fake)
        assert r1["alerts_sent"] == 1
        assert r2["alerts_sent"] == 0
        assert len(fake.calls) == 1

    def test_no_contacts_sets_no_contacts_without_crashing(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.dose_log import get_dose_logs_collection

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        dose = _make_dose(uid)

        res = process_escalations(now=datetime.now(timezone.utc), provider=fake)
        assert res["no_contacts"] == 1
        assert res["alerts_sent"] == 0
        assert len(fake.calls) == 0

        updated = get_dose_logs_collection().find_one({"_id": dose["_id"]})
        assert updated["escalation_status"] == "no_contacts"

    def test_notify_on_missed_false_is_skipped(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.dose_log import get_dose_logs_collection

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Muted Primary", phone="9876543210", priority=1, notify_on_missed=False)
        _make_contact(uid, name="Active Secondary", phone="9876500000", priority=2, notify_on_missed=True)

        t0 = datetime(2026, 5, 1, 3, 0, 0, tzinfo=timezone.utc)
        dose = _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10))

        res = process_escalations(now=t0, provider=fake)
        assert res["alerts_sent"] == 1
        assert len(fake.calls) == 1
        assert fake.calls[0]["to"] == "+919876500000"

        updated = get_dose_logs_collection().find_one({"_id": dose["_id"]})
        assert updated["escalation_status"] == "completed"

    def test_provider_failure_retried_up_to_max_attempts_then_moves_on(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.alert_log import get_alert_logs_collection
        from app.models.dose_log import get_dose_logs_collection

        # Fail first 2 calls (MAX_ALERT_ATTEMPTS=2 for primary), then succeed for secondary
        fake = FakeProvider(fail_times=2)
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)
        _make_contact(uid, name="Arun", phone="9876500000", priority=2)

        t0 = datetime(2026, 5, 1, 3, 0, 0, tzinfo=timezone.utc)
        dose = _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10))

        # Attempt 1 fails
        r1 = process_escalations(now=t0, provider=fake)
        assert r1["failed"] == 1
        assert r1["alerts_sent"] == 0
        assert len(fake.calls) == 1

        # Attempt 2 fails -> max attempts (2) reached, moves on & schedules secondary after step delay
        r2 = process_escalations(now=t0 + timedelta(minutes=1), provider=fake)
        assert r2["failed"] == 1
        assert len(fake.calls) == 2

        d_mid = get_dose_logs_collection().find_one({"_id": dose["_id"]})
        assert d_mid["escalation_level"] == 1
        assert d_mid["escalation_status"] == "in_progress"

        # Immediately at +2 min (before step delay): neither primary nor secondary called
        r3 = process_escalations(now=t0 + timedelta(minutes=2), provider=fake)
        assert r3["processed"] == 0
        assert len(fake.calls) == 2

        # After step delay (+6 min from t0 -> 5 min after attempt 2 at t0+1): secondary alerted!
        r4 = process_escalations(now=t0 + timedelta(minutes=6), provider=fake)
        assert r4["alerts_sent"] == 1
        assert len(fake.calls) == 3
        assert fake.calls[2]["to"] == "+919876500000"

        logs = list(get_alert_logs_collection().find({"user_id": uid}).sort([("created_at", 1)]))
        assert logs[0]["status"] == "failed"
        assert logs[0]["attempt"] == 2
        assert logs[1]["status"] == "sent"

    def test_stale_and_none_doses_send_nothing(self, ctx):
        from app.services.escalation_service import process_escalations

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)

        _make_dose(uid, status="missed", escalation_status="stale")
        _make_dose(uid, status="missed", escalation_status="none")

        res = process_escalations(now=datetime.now(timezone.utc), provider=fake)
        assert res["processed"] == 0
        assert res["alerts_sent"] == 0
        assert len(fake.calls) == 0

    def test_daily_limit_enforced(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.alert_log import get_alert_logs_collection

        ctx.config["MAX_ALERTS_PER_USER_PER_DAY"] = 2
        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="Priya", phone="9876543210", priority=1)

        t0 = datetime(2026, 5, 1, 5, 0, 0, tzinfo=timezone.utc)
        for i in range(3):
            _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10 + i))

        res = process_escalations(now=t0, provider=fake)
        assert res["alerts_sent"] == 2
        assert res["skipped"] == 1
        assert len(fake.calls) == 2

        skipped = get_alert_logs_collection().find_one({"user_id": uid, "status": "skipped"})
        assert skipped is not None
        assert skipped["error"] == "daily limit"

    def test_invalid_phone_recorded_as_skipped(self, ctx):
        from app.services.escalation_service import process_escalations
        from app.models.alert_log import get_alert_logs_collection

        fake = FakeProvider()
        user = _make_user()
        uid = str(user["_id"])
        _make_contact(uid, name="BadPhone", phone="garbage-123", priority=1)

        t0 = datetime(2026, 5, 1, 5, 0, 0, tzinfo=timezone.utc)
        _make_dose(uid, scheduled_at=t0 - timedelta(minutes=10))

        res = process_escalations(now=t0, provider=fake)
        assert res["skipped"] == 1
        assert res["alerts_sent"] == 0
        assert len(fake.calls) == 0

        log = get_alert_logs_collection().find_one({"user_id": uid})
        assert log["status"] == "skipped"
        assert log["error"] == "invalid phone"


# ── 2. Phone normalization & message building tests ───────────────────────────

class TestNotificationHelpers:

    def test_to_e164_formats(self, ctx):
        from app.services.notification_service import to_e164

        assert to_e164("9876543210") == "+919876543210"
        assert to_e164("+919876543210") == "+919876543210"
        assert to_e164("09876543210") == "+919876543210"
        assert to_e164("+91 98765-43210") == "+919876543210"
        assert to_e164("garbage") is None
        assert to_e164("12345") is None
        assert to_e164("") is None
        assert to_e164(None) is None
        assert to_e164("+09876543210") is None

    def test_message_excludes_medicine_by_default_and_under_160_chars(self, ctx):
        from app.services.notification_service import build_missed_dose_message

        user = {"name": "Ramesh Kumar"}
        dose = {
            "scheduled_at": datetime(2026, 5, 1, 2, 30, 0, tzinfo=timezone.utc),  # 8:00 AM IST
            "medicine_snapshot": {"name": "Metformin Hydrochloride Extended Release 500mg"},
        }

        msg_hidden = build_missed_dose_message(user, dose, include_medicine_name=False)
        assert "Metformin" not in msg_hidden
        assert "8:00 AM" in msg_hidden
        assert "Ramesh" in msg_hidden
        assert len(msg_hidden) < 160

        msg_shown = build_missed_dose_message(user, dose, include_medicine_name=True)
        assert "Metformin" in msg_shown
        assert "8:00 AM" in msg_shown
        assert len(msg_shown) < 160

        voice_msg = build_missed_dose_message(user, dose, include_medicine_name=False, channel="voice")
        assert "Metformin" not in voice_msg
        assert "8:00 AM" in voice_msg

    def test_twilio_missing_credentials_falls_back_to_log_provider(self, ctx, caplog):
        from app.services.notification_service import get_alert_provider, LogProvider
        import app.services.notification_service as ns

        ns._warned_twilio_fallback = False
        ctx.config["ALERT_PROVIDER"] = "twilio"
        ctx.config["TWILIO_ACCOUNT_SID"] = ""
        ctx.config["TWILIO_AUTH_TOKEN"] = ""
        ctx.config["TWILIO_FROM_NUMBER"] = ""

        provider = get_alert_provider()
        assert isinstance(provider, LogProvider)
        assert provider.name == "log"


# ── 3. Dose undo & API endpoints tests ────────────────────────────────────────

class TestAlertsApiAndUndo:

    def test_undo_resets_escalation_level_and_timestamps(self, ctx):
        from app.models.dose_log import undo_dose_taken, get_dose_logs_collection

        now = datetime.now(timezone.utc)
        dose = _make_dose("u1", status="missed", escalation_status="in_progress", escalation_level=1)
        get_dose_logs_collection().update_one(
            {"_id": dose["_id"]},
            {
                "$set": {
                    "status": "taken",
                    "taken_at": now,
                    "last_escalated_at": now,
                    "next_escalation_at": now + timedelta(minutes=5),
                    "lease_until": now + timedelta(minutes=2),
                }
            },
        )
        reverted = undo_dose_taken(str(dose["_id"]), "u1")
        assert reverted["status"] == "pending"
        assert reverted["escalation_status"] == "none"
        assert reverted["escalation_level"] == 0
        assert reverted["last_escalated_at"] is None
        assert reverted["next_escalation_at"] is None
        assert reverted["lease_until"] is None

    def test_alerts_endpoint_and_test_alert_rate_limit(self, app):
        from app.services.auth_service import create_token

        with app.app_context():
            u1 = _make_user("Alice", "alice@example.com")
            u2 = _make_user("Bob", "bob@example.com")
            u1_id = str(u1["_id"])
            u2_id = str(u2["_id"])
            c1 = _make_contact(u1_id, name="Mom", phone="9876543210", priority=1)
            c2 = _make_contact(u2_id, name="Dad", phone="9876500001", priority=1)
            token1 = create_token(u1_id)

        client = app.test_client()
        headers = {"Authorization": f"Bearer {token1}"}

        # Another user's contact -> 404
        r_other = client.post(f"/api/contacts/{c2['_id']}/test-alert", headers=headers)
        assert r_other.status_code == 404

        # Invalid id -> 400
        r_bad = client.post("/api/contacts/not-an-id/test-alert", headers=headers)
        assert r_bad.status_code == 400

        # 3 test alerts succeed, 4th returns 429
        for _ in range(3):
            r = client.post(f"/api/contacts/{c1['_id']}/test-alert", headers=headers)
            assert r.status_code == 200
            body = r.get_json()
            assert body["success"] is True
            assert body["data"]["alert"]["kind"] == "test"

        r_limit = client.post(f"/api/contacts/{c1['_id']}/test-alert", headers=headers)
        assert r_limit.status_code == 429

        # GET /api/alerts returns only u1's 3 alerts with masked phones
        r_list = client.get("/api/alerts?limit=20", headers=headers)
        assert r_list.status_code == 200
        data = r_list.get_json()["data"]
        assert data["provider"] == "log"
        assert len(data["alerts"]) == 3
        assert all(a["phone_masked"] == "*********3210" for a in data["alerts"])

        # GET /api/health includes alerts metadata without secrets
        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        h_data = r_health.get_json()["data"]
        assert h_data["alerts"]["provider"] == "log"
        assert h_data["alerts"]["channels"] == ["sms"]
