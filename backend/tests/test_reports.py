"""
tests/test_reports.py

Unit tests for the report calculation functions in report_service.py.
Pure Python — no database, no Flask, no mongomock needed for most tests.
Tests that need a DB use the mongomock fixture from test_scheduler.py style.

Run:
    cd backend
    .\\venv\\Scripts\\pytest tests/test_reports.py -v
"""
import os
import sys
import pytest
from datetime import datetime, timezone, timedelta, date

os.environ.setdefault("SCHEDULER_ENABLED", "false")
os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("APP_TIMEZONE", "Asia/Kolkata")
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ.setdefault("JWT_SECRET_KEY", "test-jwt-secret")


# ── Pure-math helpers (no DB needed) ─────────────────────────────────────────

def _log(status, was_late=False, date_str="2024-11-01", time_str="09:00",
         medicine_id="med1", name="TestMed"):
    return {
        "scheduled_date": date_str,
        "scheduled_time": time_str,
        "status": status,
        "was_late": was_late,
        "medicine_id": medicine_id,
        "medicine_snapshot": {"name": name},
    }


from app.services.report_service import (
    compute_totals,
    compute_daily,
    compute_streak_extended,
    compute_by_medicine,
    compute_by_time_of_day,
    compute_recent_missed,
    _time_bucket,
    _adherence,
)


# ── Adherence math ────────────────────────────────────────────────────────────

class TestAdherenceMath:

    def test_basic_adherence(self):
        logs = [_log("taken")] * 8 + [_log("missed")] * 2
        t = compute_totals(logs)
        assert t["adherence_percent"] == 80
        assert t["taken"] == 8
        assert t["missed"] == 2

    def test_pending_excluded_from_adherence(self):
        """Pending doses must NOT lower the adherence score."""
        logs = [_log("taken")] * 5 + [_log("missed")] * 1 + [_log("pending")] * 10
        t = compute_totals(logs)
        # 5 taken / (5 taken + 1 missed) = 83%
        assert t["adherence_percent"] == 83
        assert t["pending"] == 10

    def test_zero_resolved_gives_null(self):
        """Zero resolved doses → adherence is null, never 0."""
        logs = [_log("pending")] * 5
        t = compute_totals(logs)
        assert t["adherence_percent"] is None
        assert t["on_time_percent"] is None

    def test_all_taken_gives_100(self):
        logs = [_log("taken")] * 7
        t = compute_totals(logs)
        assert t["adherence_percent"] == 100

    def test_all_missed_gives_0(self):
        logs = [_log("missed")] * 3
        t = compute_totals(logs)
        assert t["adherence_percent"] == 0

    def test_late_take_counts_as_taken(self):
        """A dose taken late (was_late=True) counts as 'taken' for adherence."""
        logs = [_log("taken", was_late=True)] * 3 + [_log("missed")] * 1
        t = compute_totals(logs)
        # 3 / (3+1) = 75%
        assert t["adherence_percent"] == 75
        assert t["late"] == 3

    def test_late_take_not_counted_in_on_time(self):
        """A dose taken late is NOT on-time."""
        logs = [
            _log("taken", was_late=False),  # on-time
            _log("taken", was_late=True),   # late
            _log("missed"),                  # missed
        ]
        t = compute_totals(logs)
        # on_time = 1 / (2+1) = 33%
        assert t["on_time_percent"] == 33
        assert t["adherence_percent"] == 67

    def test_empty_logs(self):
        t = compute_totals([])
        assert t["scheduled"] == 0
        assert t["adherence_percent"] is None


# ── Daily breakdown ───────────────────────────────────────────────────────────

class TestDailyBreakdown:

    def test_every_day_in_range_present(self):
        """compute_daily must include EVERY day even if no logs exist."""
        logs = [_log("taken", date_str="2024-11-15")]
        daily = compute_daily(logs, "2024-11-10", "2024-11-20")
        assert len(daily) == 11  # 10 to 20 inclusive
        dates = [d["date"] for d in daily]
        assert "2024-11-10" in dates
        assert "2024-11-20" in dates

    def test_days_with_no_logs_have_zeros(self):
        logs = [_log("taken", date_str="2024-11-15")]
        daily = compute_daily(logs, "2024-11-14", "2024-11-16")
        by_date = {d["date"]: d for d in daily}
        # 14th has no logs
        assert by_date["2024-11-14"]["taken"] == 0
        assert by_date["2024-11-14"]["missed"] == 0
        assert by_date["2024-11-14"]["adherence_percent"] is None

    def test_daily_ordered_oldest_first(self):
        logs = []
        daily = compute_daily(logs, "2024-11-01", "2024-11-05")
        dates = [d["date"] for d in daily]
        assert dates == sorted(dates)

    def test_weekday_labels(self):
        # 2024-11-25 is a Monday
        daily = compute_daily([], "2024-11-25", "2024-11-25")
        assert daily[0]["weekday"] == "Mon"


# ── Streak ────────────────────────────────────────────────────────────────────

class TestStreak:

    def test_simple_streak(self):
        """3 consecutive taken days → streak = 3."""
        logs = [
            _log("taken", date_str="2024-11-20"),
            _log("taken", date_str="2024-11-21"),
            _log("taken", date_str="2024-11-22"),
        ]
        s = compute_streak_extended(logs, "2024-11-22", "2024-11-20")
        assert s == 3

    def test_missed_day_breaks_streak(self):
        """A missed dose on 11-21 stops the streak at 1 (only 11-22)."""
        logs = [
            _log("taken", date_str="2024-11-20"),
            _log("missed", date_str="2024-11-21"),
            _log("taken", date_str="2024-11-22"),
        ]
        s = compute_streak_extended(logs, "2024-11-22", "2024-11-20")
        assert s == 1  # only 22nd counts

    def test_days_without_doses_skipped(self):
        """Days with no resolved doses are skipped (don't break streak)."""
        logs = [
            _log("taken", date_str="2024-11-20"),
            # 11-21 has no logs at all
            _log("taken", date_str="2024-11-22"),
        ]
        s = compute_streak_extended(logs, "2024-11-22", "2024-11-20")
        assert s == 2  # 22 + 20; 21 skipped

    def test_today_with_only_pending_does_not_extend_streak(self):
        """Today with only pending doses (not resolved) must not count in streak."""
        logs = [
            _log("taken", date_str="2024-11-21"),
            _log("pending", date_str="2024-11-22"),  # today, unresolved
        ]
        s = compute_streak_extended(logs, "2024-11-22", "2024-11-21")
        # 11-22 has 0 resolved → skipped; 11-21 has 1 taken → streak = 1
        assert s == 1

    def test_all_missed_streak_zero(self):
        logs = [_log("missed", date_str="2024-11-22")]
        s = compute_streak_extended(logs, "2024-11-22", "2024-11-22")
        assert s == 0

    def test_empty_logs_streak_zero(self):
        s = compute_streak_extended([], "2024-11-22", "2024-11-20")
        assert s == 0


# ── Per-medicine grouping ─────────────────────────────────────────────────────

class TestByMedicine:

    def test_groups_by_medicine_id(self):
        logs = [
            _log("taken", medicine_id="m1", name="Aspirin"),
            _log("taken", medicine_id="m1", name="Aspirin"),
            _log("missed", medicine_id="m2", name="Metformin"),
        ]
        result = compute_by_medicine(logs)
        ids = [m["medicine_id"] for m in result]
        assert "m1" in ids
        assert "m2" in ids

    def test_uses_snapshot_name(self):
        logs = [_log("taken", medicine_id="m1", name="Aspirin")]
        result = compute_by_medicine(logs)
        m1 = next(m for m in result if m["medicine_id"] == "m1")
        assert m1["name"] == "Aspirin"

    def test_deleted_medicine_history_still_appears(self):
        """medicine_id with no active medicine still shows up (history is permanent)."""
        logs = [_log("missed", medicine_id="deleted_med", name="OldMed")]
        result = compute_by_medicine(logs)
        assert any(m["medicine_id"] == "deleted_med" for m in result)

    def test_sorted_by_lowest_adherence_first(self):
        """Medicines sorted: lowest adherence first, None last."""
        logs = [
            _log("taken", medicine_id="m_good", name="Good"),
            _log("taken", medicine_id="m_good", name="Good"),
            _log("taken", medicine_id="m_good", name="Good"),
            _log("missed", medicine_id="m_bad", name="Bad"),
            _log("missed", medicine_id="m_bad", name="Bad"),
        ]
        result = compute_by_medicine(logs)
        # m_bad has 0% adherence; m_good has 100%
        assert result[0]["medicine_id"] == "m_bad"
        assert result[-1]["medicine_id"] == "m_good"

    def test_no_resolved_adherence_null(self):
        logs = [_log("pending", medicine_id="m1", name="X")]
        result = compute_by_medicine(logs)
        assert result[0]["adherence_percent"] is None


# ── Time-of-day buckets ───────────────────────────────────────────────────────

class TestTimeBuckets:

    @pytest.mark.parametrize("time_str,expected", [
        ("04:59", "night"),
        ("05:00", "morning"),
        ("11:59", "morning"),
        ("12:00", "afternoon"),
        ("16:59", "afternoon"),
        ("17:00", "evening"),
        ("20:59", "evening"),
        ("21:00", "night"),
        ("23:59", "night"),
        ("00:00", "night"),
    ])
    def test_bucket_boundaries(self, time_str, expected):
        assert _time_bucket(time_str) == expected

    def test_all_4_buckets_always_present(self):
        logs = [_log("taken", time_str="09:00")]  # only morning
        result = compute_by_time_of_day(logs)
        buckets = [b["bucket"] for b in result]
        assert buckets == ["morning", "afternoon", "evening", "night"]

    def test_bucket_counts(self):
        logs = [
            _log("taken", time_str="08:00"),    # morning
            _log("missed", time_str="14:00"),   # afternoon
            _log("taken", time_str="22:00"),    # night
        ]
        result = compute_by_time_of_day(logs)
        by_bucket = {b["bucket"]: b for b in result}
        assert by_bucket["morning"]["taken"] == 1
        assert by_bucket["afternoon"]["missed"] == 1
        assert by_bucket["night"]["taken"] == 1


# ── Previous period delta ─────────────────────────────────────────────────────

class TestPreviousDelta:

    def test_delta_calculated_correctly(self):
        from app.services.report_service import compute_totals
        curr = compute_totals([_log("taken")] * 9 + [_log("missed")] * 1)   # 90%
        prev = compute_totals([_log("taken")] * 8 + [_log("missed")] * 2)   # 80%
        delta = curr["adherence_percent"] - prev["adherence_percent"]
        assert delta == 10

    def test_delta_null_when_prev_null(self):
        """If previous period has no resolved doses, delta must be null."""
        curr_adh = 80
        prev_adh = None
        delta = None if curr_adh is None or prev_adh is None else curr_adh - prev_adh
        assert delta is None


# ── Recent missed ─────────────────────────────────────────────────────────────

class TestRecentMissed:

    def test_returns_newest_first(self):
        logs = [
            _log("missed", date_str="2024-11-20", time_str="09:00"),
            _log("missed", date_str="2024-11-22", time_str="09:00"),
            _log("missed", date_str="2024-11-21", time_str="09:00"),
        ]
        result = compute_recent_missed(logs, limit=10)
        dates = [r["date"] for r in result]
        assert dates == sorted(dates, reverse=True)

    def test_limit_respected(self):
        logs = [_log("missed", date_str=f"2024-11-{d:02d}") for d in range(1, 15)]
        result = compute_recent_missed(logs, limit=5)
        assert len(result) <= 5

    def test_only_missed_included(self):
        logs = [
            _log("taken", date_str="2024-11-22"),
            _log("missed", date_str="2024-11-21"),
            _log("pending", date_str="2024-11-23"),
        ]
        result = compute_recent_missed(logs)
        assert all(r["date"] == "2024-11-21" for r in result)
        assert len(result) == 1


# ── API param validation (needs Flask app) ────────────────────────────────────

import mongomock
import pymongo


@pytest.fixture
def mongo_client():
    client = mongomock.MongoClient()
    yield client
    client.close()


@pytest.fixture
def app(mongo_client, monkeypatch):
    monkeypatch.setattr(pymongo, "MongoClient", lambda *a, **kw: mongo_client)
    for mod in list(sys.modules.keys()):
        if mod.startswith("app"):
            del sys.modules[mod]
    from app import create_app, extensions
    extensions.mongo.client = mongo_client
    extensions.mongo.db = mongo_client["thunai_test"]
    application = create_app({"TESTING": True, "DB_NAME": "thunai_test"})
    yield application
    mongo_client.drop_database("thunai_test")


@pytest.fixture
def ctx(app):
    with app.app_context():
        yield app


def _make_user_and_token(client, name="Testuser"):
    import uuid
    email = f"report-test-{uuid.uuid4().hex[:6]}@example.com"
    res = client.post(
        "/api/auth/signup",
        json={"name": name, "email": email, "password": "Test1234", "terms_accepted": True},
    )
    data = res.get_json()
    token = data.get("data", {}).get("token") or data.get("token")
    return token, email


class TestAPIValidation:

    def test_days_must_be_7_14_or_30(self, app):
        with app.test_client() as client:
            token, _ = _make_user_and_token(client)
            r = client.get("/api/reports/summary?days=15",
                           headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 400

    def test_days_default_7(self, app):
        with app.test_client() as client:
            token, _ = _make_user_and_token(client)
            r = client.get("/api/reports/summary",
                           headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 200
            data = r.get_json()
            assert data["data"]["range"]["days"] == 7

    def test_invalid_end_format_gives_400(self, app):
        with app.test_client() as client:
            token, _ = _make_user_and_token(client)
            r = client.get("/api/reports/summary?end=not-a-date",
                           headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 400

    def test_future_end_clamped_to_today(self, app):
        with app.test_client() as client:
            token, _ = _make_user_and_token(client)
            r = client.get("/api/reports/summary?end=2099-12-31",
                           headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 200
            data = r.get_json()
            from datetime import date
            # end must not be in the future
            assert data["data"]["range"]["end"] <= date.today().isoformat()

    def test_no_token_gives_401(self, app):
        with app.test_client() as client:
            r = client.get("/api/reports/summary")
            assert r.status_code == 401

    def test_empty_history_gives_null_percentages(self, app):
        """A new user with no logs gets null adherence, not 0%."""
        with app.test_client() as client:
            token, _ = _make_user_and_token(client)
            r = client.get("/api/reports/summary",
                           headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 200
            data = r.get_json()["data"]
            assert data["totals"]["adherence_percent"] is None
            assert data["totals"]["on_time_percent"] is None

    def test_user_isolation(self, app):
        """User B must not see User A's logs."""
        with app.test_client() as client:
            tokenA, _ = _make_user_and_token(client, "UserA")
            tokenB, _ = _make_user_and_token(client, "UserB")

            # Directly insert a log for user A
            from bson import ObjectId
            db = mongo_client = app.extensions.get("mongo", None)
            # Insert log via the collection directly
            from app.extensions import mongo as _mongo
            col = _mongo.get_db()["dose_logs"]
            col.insert_one({
                "user_id": "fake_user_a_id",
                "medicine_id": str(ObjectId()),
                "scheduled_date": "2024-11-20",
                "scheduled_time": "09:00",
                "status": "taken",
                "was_late": False,
                "medicine_snapshot": {"name": "MedA"},
            })

            # B's report should have 0 scheduled
            r = client.get("/api/reports/summary?days=30",
                           headers={"Authorization": f"Bearer {tokenB}"})
            data = r.get_json()["data"]
            assert data["totals"]["scheduled"] == 0

    def test_response_has_all_required_keys(self, app):
        """Check the response shape has all required top-level keys."""
        with app.test_client() as client:
            token, _ = _make_user_and_token(client)
            r = client.get("/api/reports/summary",
                           headers={"Authorization": f"Bearer {token}"})
            data = r.get_json()["data"]
            for key in ["range", "totals", "previous", "streak_days",
                        "daily", "by_medicine", "by_time_of_day", "recent_missed"]:
                assert key in data, f"Missing key: {key}"
