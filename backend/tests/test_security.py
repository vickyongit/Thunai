"""
tests/test_security.py

Comprehensive tests for Step 12A: Security Hardening & Privacy.
Uses pytest + mongomock.

RUN TESTS:
    .\\venv\\Scripts\\python.exe -m pytest tests/test_security.py -v
"""
import os
import sys
import json
import jwt
import pytest
from datetime import datetime, timezone, timedelta
from bson import ObjectId

os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["APP_ENV"] = "development"
os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("APP_TIMEZONE", "Asia/Kolkata")
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ.setdefault("JWT_SECRET_KEY", "test-jwt-secret")

import mongomock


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
    extensions.mongo.db = mongo_client["thunai_test_sec"]

    application = create_app(
        {
            "TESTING": True,
            "APP_ENV": "development",
            "DB_NAME": "thunai_test_sec",
            "SECRET_KEY": "test-secret",
            "JWT_SECRET_KEY": "test-jwt-secret",
            "ALERT_PROVIDER": "log",
            "ALERT_CHANNELS": ["sms"],
        }
    )
    with application.app_context():
        from app.utils.rate_limit import create_rate_limit_indexes
        from app.models.alert_log import create_alert_log_indexes
        from app.models.dose_log import create_dose_log_indexes
        create_rate_limit_indexes()
        create_alert_log_indexes()
        create_dose_log_indexes()

    yield application
    mongo_client.drop_database("thunai_test_sec")


def _signup(client, email="alice@example.com", password="Password1", terms=True, ip="10.0.0.1"):
    body = {"name": "Alice User", "email": email, "password": password}
    if terms is not None:
        body["terms_accepted"] = terms
    return client.post(
        "/api/auth/signup",
        json=body,
        environ_base={"REMOTE_ADDR": ip},
    )


class TestProductionConfigAndCORS:

    def test_production_fails_fast_when_required_vars_missing(self, mongo_client, monkeypatch):
        import pymongo
        monkeypatch.setattr(pymongo, "MongoClient", lambda *a, **kw: mongo_client)
        from app import create_app

        # Missing all 4
        with pytest.raises(RuntimeError) as exc_info:
            create_app({
                "APP_ENV": "production",
                "SECRET_KEY": "",
                "JWT_SECRET_KEY": "",
                "MONGO_URI": "",
                "CLIENT_URLS": [],
            })
        msg = str(exc_info.value)
        for missing_key in ("SECRET_KEY", "JWT_SECRET_KEY", "MONGO_URI", "CLIENT_URLS"):
            assert missing_key in msg

        # Missing only CLIENT_URLS
        with pytest.raises(RuntimeError) as exc2:
            create_app({
                "APP_ENV": "production",
                "SECRET_KEY": "prod-secret-val",
                "JWT_SECRET_KEY": "prod-jwt-val",
                "MONGO_URI": "mongodb://prod-host:27017",
                "CLIENT_URLS": "",
            })
        assert "CLIENT_URLS" in str(exc2.value)

    def test_production_succeeds_forces_debug_false_and_excludes_localhost_cors(self, mongo_client, monkeypatch):
        import pymongo
        monkeypatch.setattr(pymongo, "MongoClient", lambda *a, **kw: mongo_client)
        from app import create_app

        prod_app = create_app({
            "APP_ENV": "production",
            "DEBUG": True,
            "SECRET_KEY": "prod-secret-val",
            "JWT_SECRET_KEY": "prod-jwt-val",
            "MONGO_URI": "mongodb://prod-host:27017",
            "CLIENT_URLS": "https://app.thunai.in, https://www.thunai.in/",
        })
        assert prod_app.config["DEBUG"] is False

        client = prod_app.test_client()
        r_ok = client.get("/api/health", headers={"Origin": "https://app.thunai.in"})
        assert r_ok.headers.get("Access-Control-Allow-Origin") == "https://app.thunai.in"

        r_local = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
        assert r_local.headers.get("Access-Control-Allow-Origin") is None

    def test_security_headers_and_413_limit(self, app):
        client = app.test_client()
        r = client.get("/api/health")
        assert r.headers.get("X-Content-Type-Options") == "nosniff"
        assert r.headers.get("X-Frame-Options") == "DENY"
        assert r.headers.get("Referrer-Policy") == "no-referrer"
        assert "camera=()" in r.headers.get("Permissions-Policy", "")
        assert "microphone=()" in r.headers.get("Permissions-Policy", "")
        assert r.headers.get("Cache-Control") == "no-store"
        # HTTP request does not set HSTS; HTTPS does
        assert r.headers.get("Strict-Transport-Security") is None

        r_https = client.get("/api/health", base_url="https://app.thunai.in")
        assert "max-age=" in (r_https.headers.get("Strict-Transport-Security") or "")

        # Body > 100 KB returns 413 in standard JSON format
        oversized = json.dumps({"data": "x" * (110 * 1024)})
        r_big = client.post("/api/auth/login", data=oversized, content_type="application/json")
        assert r_big.status_code == 413
        body = r_big.get_json()
        assert body["success"] is False
        assert body["error"]["code"] == "PAYLOAD_TOO_LARGE"


class TestRateLimitingAndTiming:

    def test_login_rate_limit_per_email_and_cleared_on_success(self, app):
        client = app.test_client()
        assert _signup(client, email="locktest@example.com", password="Password1").status_code == 201

        # 4 bad logins allowed (401); 5th bad login recorded -> next attempt 429
        for i in range(5):
            r = client.post(
                "/api/auth/login",
                json={"email": "locktest@example.com", "password": "WrongPassword1"},
                environ_base={"REMOTE_ADDR": f"10.0.1.{i}"},  # distinct IPs so IP limit doesn't trigger
            )
            assert r.status_code == 401

        r_locked = client.post(
            "/api/auth/login",
            json={"email": "locktest@example.com", "password": "Password1"},
            environ_base={"REMOTE_ADDR": "10.0.1.99"},
        )
        assert r_locked.status_code == 429
        assert "Retry-After" in r_locked.headers
        assert r_locked.get_json()["error"]["retry_after_seconds"] >= 1

        # Test clearing counter on successful login (use 2nd user)
        assert _signup(client, email="cleartest@example.com", password="Password1", ip="10.0.2.1").status_code == 201
        for i in range(3):
            assert client.post(
                "/api/auth/login",
                json={"email": "cleartest@example.com", "password": "Wrong1"},
                environ_base={"REMOTE_ADDR": "10.0.2.2"},
            ).status_code == 401

        # Successful login clears email counter
        assert client.post(
            "/api/auth/login",
            json={"email": "cleartest@example.com", "password": "Password1"},
            environ_base={"REMOTE_ADDR": "10.0.2.3"},
        ).status_code == 200

        # Can fail another 4 times without immediately hitting 429
        for i in range(3):
            assert client.post(
                "/api/auth/login",
                json={"email": "cleartest@example.com", "password": "Wrong1"},
                environ_base={"REMOTE_ADDR": f"10.0.3.{i}"},
            ).status_code == 401

    def test_login_rate_limit_per_ip(self, app):
        client = app.test_client()
        for i in range(10):
            r = client.post(
                "/api/auth/login",
                json={"email": f"u{i}@example.com", "password": "WrongPassword1"},
                environ_base={"REMOTE_ADDR": "192.168.1.50"},
            )
            assert r.status_code == 401

        r_429 = client.post(
            "/api/auth/login",
            json={"email": "another@example.com", "password": "WrongPassword1"},
            environ_base={"REMOTE_ADDR": "192.168.1.50"},
        )
        assert r_429.status_code == 429
        assert int(r_429.headers.get("Retry-After", "0")) >= 1

    def test_signup_rate_limit_per_ip(self, app):
        client = app.test_client()
        for i in range(5):
            r = _signup(client, email=f"s{i}@example.com", ip="172.16.0.10")
            assert r.status_code == 201
        r_429 = _signup(client, email="s6@example.com", ip="172.16.0.10")
        assert r_429.status_code == 429
        assert "Retry-After" in r_429.headers

    def test_unknown_email_login_runs_dummy_verify_password(self, app, monkeypatch):
        from app.blueprints.auth import routes as auth_routes

        calls = []
        orig_verify = auth_routes.verify_password

        def tracked_verify(plain, hashed):
            calls.append((plain, hashed))
            return orig_verify(plain, hashed)

        monkeypatch.setattr(auth_routes, "verify_password", tracked_verify)

        r = app.test_client().post(
            "/api/auth/login",
            json={"email": "doesnotexist@example.com", "password": "SomePassword1"},
        )
        assert r.status_code == 401
        assert len(calls) == 1


class TestTokenVersioningAndPassword:

    def test_change_password_and_logout_all_invalidate_old_tokens(self, app):
        client = app.test_client()
        r_su = _signup(client, email="tvuser@example.com", password="Password1")
        assert r_su.status_code == 201
        token_v0 = r_su.get_json()["data"]["token"]

        # Wrong current password -> 401, old token still works
        r_bad_pw = client.post(
            "/api/auth/change-password",
            json={"current_password": "WrongPassword1", "new_password": "NewPassword2"},
            headers={"Authorization": f"Bearer {token_v0}"},
        )
        assert r_bad_pw.status_code == 401
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_v0}"}).status_code == 200

        # Weak new password -> 400
        r_weak = client.post(
            "/api/auth/change-password",
            json={"current_password": "Password1", "new_password": "weak"},
            headers={"Authorization": f"Bearer {token_v0}"},
        )
        assert r_weak.status_code == 400

        # Valid change-password -> returns token_v1, old token_v0 rejected
        r_chg = client.post(
            "/api/auth/change-password",
            json={"current_password": "Password1", "new_password": "NewPassword2"},
            headers={"Authorization": f"Bearer {token_v0}"},
        )
        assert r_chg.status_code == 200
        token_v1 = r_chg.get_json()["data"]["token"]
        assert token_v1 != token_v0

        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_v0}"}).status_code == 401
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_v1}"}).status_code == 200

        # logout-all -> returns token_v2, token_v1 rejected
        r_la = client.post("/api/auth/logout-all", headers={"Authorization": f"Bearer {token_v1}"})
        assert r_la.status_code == 200
        token_v2 = r_la.get_json()["data"]["token"]
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_v1}"}).status_code == 401
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_v2}"}).status_code == 200

    def test_legacy_token_without_tv_claim_still_works(self, app):
        from app.models.user import insert_user
        from app.services.auth_service import hash_password

        with app.app_context():
            u = insert_user("Legacy User", "legacy@example.com", hash_password("Password1"))
            uid = str(u["_id"])
            legacy_token = jwt.encode(
                {
                    "sub": uid,
                    "iat": datetime.now(timezone.utc),
                    "exp": datetime.now(timezone.utc) + timedelta(hours=1),
                },
                app.config["JWT_SECRET_KEY"],
                algorithm="HS256",
            )

        r = app.test_client().get("/api/auth/me", headers={"Authorization": f"Bearer {legacy_token}"})
        assert r.status_code == 200


class TestAccountExportDeleteAndTerms:

    def test_terms_accepted_required_at_signup(self, app):
        client = app.test_client()
        assert _signup(client, email="no1@example.com", terms=False).status_code == 400
        assert _signup(client, email="no2@example.com", terms=None).status_code == 400
        r_ok = _signup(client, email="yes@example.com", terms=True)
        assert r_ok.status_code == 201

    def test_export_and_delete_account_isolation_and_retry(self, app, monkeypatch):
        from app.models.medicine import get_medicines_collection
        from app.models.contact import get_contacts_collection
        from app.models.dose_log import get_dose_logs_collection
        from app.models.alert_log import get_alert_logs_collection
        from app.models.coach_tip import get_coach_tips_collection
        from app.models.user import get_users_collection

        client = app.test_client()
        r1 = _signup(client, email="owner@example.com", password="Password1", ip="10.1.0.1")
        r2 = _signup(client, email="other@example.com", password="Password1", ip="10.1.0.2")
        t1 = r1.get_json()["data"]["token"]
        u1 = r1.get_json()["data"]["user"]["id"]
        u2 = r2.get_json()["data"]["user"]["id"]

        with app.app_context():
            now = datetime.now(timezone.utc)
            # Seed records for BOTH u1 and u2 across all collections
            for uid, tag in ((u1, "u1"), (u2, "u2")):
                get_medicines_collection().insert_one({
                    "_id": ObjectId(), "user_id": uid, "name": f"Med-{tag}", "dosage": "10mg",
                    "pills_per_dose": 1, "times": ["08:00"], "repeat_type": "daily",
                    "start_date": "2024-01-01", "deleted_at": now if tag == "u1" else None,
                    "created_at": now, "updated_at": now,
                })
                get_contacts_collection().insert_one({
                    "_id": ObjectId(), "user_id": uid, "name": f"Contact-{tag}",
                    "phone": "9876543210", "relationship": "son", "priority": 1,
                    "notify_on_missed": True, "consent_confirmed": True, "created_at": now, "updated_at": now,
                })
                get_dose_logs_collection().insert_one({
                    "_id": ObjectId(), "user_id": uid, "medicine_id": str(ObjectId()),
                    "scheduled_date": "2026-05-01", "scheduled_time": "08:00",
                    "scheduled_at": now, "status": "taken", "medicine_snapshot": {"name": f"Med-{tag}"},
                    "created_at": now, "updated_at": now,
                })
                get_alert_logs_collection().insert_one({
                    "_id": ObjectId(), "user_id": uid, "contact_id": str(ObjectId()),
                    "contact_name": f"Contact-{tag}", "phone_masked": "******3210",
                    "channel": "sms", "level": 1, "kind": "test", "status": "sent",
                    "provider": "log", "attempt": 1, "created_at": now, "updated_at": now,
                })
                get_coach_tips_collection().insert_one({
                    "_id": ObjectId(), "user_id": uid, "date": "2026-05-01", "language": "en",
                    "summary": f"Sum-{tag}", "tips": [], "source": "fallback", "refresh_count": 0,
                    "created_at": now, "updated_at": now,
                })

        # Export contains ONLY u1's data (including soft-deleted Med-u1), NO password_hash/token_version
        r_exp = client.get("/api/account/export", headers={"Authorization": f"Bearer {t1}"})
        assert r_exp.status_code == 200
        assert "attachment" in (r_exp.headers.get("Content-Disposition") or "")
        exp = r_exp.get_json()["data"]
        assert "password_hash" not in exp["profile"]
        assert "token_version" not in exp["profile"]
        assert [m["name"] for m in exp["medicines"]] == ["Med-u1"]
        assert [c["name"] for c in exp["contacts"]] == ["Contact-u1"]
        assert len(exp["dose_logs"]) == 1
        assert len(exp["alert_logs"]) == 1
        assert [t["summary"] for t in exp["coach_tips"]] == ["Sum-u1"]

        # Wrong password -> 401 and deletes NOTHING
        r_wrong = client.delete(
            "/api/account",
            json={"password": "WrongPassword1"},
            headers={"Authorization": f"Bearer {t1}"},
        )
        assert r_wrong.status_code == 401
        with app.app_context():
            assert get_users_collection().count_documents({"_id": ObjectId(u1)}) == 1
            assert get_medicines_collection().count_documents({"user_id": u1}) == 1

        # Simulate partial deletion (user already deleted children except coach_tips, then retries)
        from app.blueprints.account import routes as acct_routes
        orig_coach_col = acct_routes.get_coach_tips_collection
        monkeypatch.setattr(
            acct_routes,
            "get_coach_tips_collection",
            lambda: (_ for _ in ()).throw(RuntimeError("transient error")),
        )
        r_partial = client.delete(
            "/api/account",
            json={"password": "Password1"},
            headers={"Authorization": f"Bearer {t1}"},
        )
        assert r_partial.status_code == 500
        # User still exists so retry is possible!
        with app.app_context():
            assert get_users_collection().count_documents({"_id": ObjectId(u1)}) == 1

        # Restore and retry deletion -> succeeds and leaves u2 untouched
        monkeypatch.setattr(acct_routes, "get_coach_tips_collection", orig_coach_col)
        r_del = client.delete(
            "/api/account",
            json={"password": "Password1"},
            headers={"Authorization": f"Bearer {t1}"},
        )
        assert r_del.status_code == 200

        with app.app_context():
            assert get_users_collection().count_documents({"_id": ObjectId(u1)}) == 0
            assert get_medicines_collection().count_documents({"user_id": u1}) == 0
            assert get_contacts_collection().count_documents({"user_id": u1}) == 0
            assert get_dose_logs_collection().count_documents({"user_id": u1}) == 0
            assert get_alert_logs_collection().count_documents({"user_id": u1}) == 0
            assert get_coach_tips_collection().count_documents({"user_id": u1}) == 0

            # Other user u2 completely intact
            assert get_users_collection().count_documents({"_id": ObjectId(u2)}) == 1
            assert get_medicines_collection().count_documents({"user_id": u2}) == 1
            assert get_contacts_collection().count_documents({"user_id": u2}) == 1
            assert get_dose_logs_collection().count_documents({"user_id": u2}) == 1
            assert get_alert_logs_collection().count_documents({"user_id": u2}) == 1
            assert get_coach_tips_collection().count_documents({"user_id": u2}) == 1


class TestContactConsent:

    def test_unconsented_contact_skipped_by_escalation_and_rejected_by_test_alert(self, app):
        from app.models.contact import get_contacts_collection
        from app.models.dose_log import get_dose_logs_collection
        from app.models.alert_log import get_alert_logs_collection
        from app.services.escalation_service import process_escalations

        client = app.test_client()
        r_su = _signup(client, email="consent@example.com", password="Password1", ip="10.2.0.1")
        token = r_su.get_json()["data"]["token"]
        uid = r_su.get_json()["data"]["user"]["id"]
        headers = {"Authorization": f"Bearer {token}"}

        # Create contact without consent_confirmed
        r_c = client.post(
            "/api/contacts/",
            json={"name": "Priya", "phone": "9876543210", "relationship": "daughter", "priority": 1},
            headers=headers,
        )
        assert r_c.status_code == 201
        cid = r_c.get_json()["data"]["contact"]["id"]
        assert r_c.get_json()["data"]["contact"]["consent_confirmed"] is False

        # Test alert rejected with 400 until confirmed
        r_test_denied = client.post(f"/api/contacts/{cid}/test-alert", headers=headers)
        assert r_test_denied.status_code == 400

        # Dose escalation skips unconsented contact and marks dose no_contacts
        with app.app_context():
            now = datetime.now(timezone.utc)
            dose_id = ObjectId()
            get_dose_logs_collection().insert_one({
                "_id": dose_id,
                "user_id": uid,
                "medicine_id": str(ObjectId()),
                "scheduled_date": "2026-05-01",
                "scheduled_time": "08:00",
                "scheduled_at": now - timedelta(minutes=10),
                "status": "missed",
                "escalation_status": "pending",
                "escalation_level": 0,
                "medicine_snapshot": {"name": "Med", "dosage": "10mg", "pills_per_dose": 1},
                "created_at": now,
                "updated_at": now,
            })

            res = process_escalations(now=now)
            assert res["no_contacts"] == 1
            assert res["alerts_sent"] == 0
            assert res["skipped"] == 1

            skipped_log = get_alert_logs_collection().find_one({"user_id": uid, "contact_id": cid})
            assert skipped_log["status"] == "skipped"
            assert skipped_log["error"] == "permission not confirmed"

            updated_dose = get_dose_logs_collection().find_one({"_id": dose_id})
            assert updated_dose["escalation_status"] == "no_contacts"

        # Confirm consent via PUT -> test-alert now succeeds (200) and escalation alerts work
        r_confirm = client.put(f"/api/contacts/{cid}", json={"consent_confirmed": True}, headers=headers)
        assert r_confirm.status_code == 200
        assert r_confirm.get_json()["data"]["contact"]["consent_confirmed"] is True

        r_test_ok = client.post(f"/api/contacts/{cid}/test-alert", headers=headers)
        assert r_test_ok.status_code == 200

        with app.app_context():
            # New missed dose now alerts the consented contact
            now2 = datetime.now(timezone.utc)
            dose2_id = ObjectId()
            get_dose_logs_collection().insert_one({
                "_id": dose2_id,
                "user_id": uid,
                "medicine_id": str(ObjectId()),
                "scheduled_date": "2026-05-02",
                "scheduled_time": "08:00",
                "scheduled_at": now2 - timedelta(minutes=10),
                "status": "missed",
                "escalation_status": "pending",
                "escalation_level": 0,
                "medicine_snapshot": {"name": "Med", "dosage": "10mg", "pills_per_dose": 1},
                "created_at": now2,
                "updated_at": now2,
            })
            res2 = process_escalations(now=now2)
            assert res2["alerts_sent"] == 1
