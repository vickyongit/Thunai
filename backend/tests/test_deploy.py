"""
Deployment, WSGI, Gunicorn config, health/liveness, and frontend config tests.
"""
import importlib.util
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone

import mongomock
import pytest

os.environ["SCHEDULER_ENABLED"] = "false"

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPO_ROOT = os.path.abspath(os.path.join(BACKEND_DIR, ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


def _patch_mongo(monkeypatch):
    mock_client = mongomock.MongoClient()

    def _init_app(self, app):
        self.cx = mock_client
        self.db = mock_client[app.config.get("DB_NAME") or "thunai_test"]

    from app import extensions

    monkeypatch.setattr(extensions.Mongo, "init_app", _init_app)
    return mock_client


@pytest.fixture
def deploy_app(monkeypatch):
    from app import create_app
    from app.schedulers import reminder_scheduler

    _patch_mongo(monkeypatch)
    # Reset module-level scheduler state cleanly for each test
    reminder_scheduler.shutdown_scheduler()
    reminder_scheduler.started_at = None
    reminder_scheduler.last_run_at = None
    reminder_scheduler.last_run_result = None
    reminder_scheduler.last_error = None

    app = create_app(
        {
            "TESTING": True,
            "APP_ENV": "development",
            "APP_VERSION": "test-1.2.3",
            "SCHEDULER_ENABLED": False,
            "SCHEDULER_INTERVAL_SECONDS": 60,
        }
    )
    yield app
    reminder_scheduler.shutdown_scheduler()


class TestHealthAndLiveness:
    def test_healthz_returns_alive_without_db(self, deploy_app, monkeypatch):
        from app import extensions

        # Even if DB check would fail, /api/healthz never touches DB and returns alive
        monkeypatch.setattr(
            extensions.mongo,
            "is_connected",
            lambda: (_ for _ in ()).throw(AssertionError("healthz must not call DB")),
        )
        client = deploy_app.test_client()
        resp = client.get("/api/healthz")
        assert resp.status_code == 200
        assert resp.get_json() == {"status": "alive"}

    def test_health_ok_with_scheduler_disabled_not_degraded(self, deploy_app):
        client = deploy_app.test_client()
        resp = client.get("/api/health")
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["status"] == "ok"
        assert body["version"] == "test-1.2.3"
        assert body["env"] == "development"
        assert body["database"] == "connected"
        assert body["scheduler"]["enabled"] is False
        assert body["scheduler"]["stale"] is False
        assert body["data"]["status"] == "ok"
        assert body["data"]["service"] == "thunai-api"

    def test_health_degraded_when_db_disconnected_still_returns_200(self, deploy_app, monkeypatch):
        from app import extensions

        monkeypatch.setattr(extensions.mongo, "is_connected", lambda: False)
        client = deploy_app.test_client()
        resp = client.get("/api/health")
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["status"] == "degraded"
        assert body["database"] == "disconnected"
        assert body["data"]["status"] == "degraded"

    def test_health_stale_scheduler_marks_degraded_and_recent_tick_is_ok(self, monkeypatch):
        from app import create_app
        from app.schedulers import reminder_scheduler

        _patch_mongo(monkeypatch)
        app = create_app(
            {
                "TESTING": True,
                "DEBUG": False,
                "APP_ENV": "development",
                "SCHEDULER_ENABLED": True,
                "SCHEDULER_INTERVAL_SECONDS": 20,
            }
        )
        try:
            client = app.test_client()

            # Right after boot, within 3 * interval grace period -> ok, not stale
            r_boot = client.get("/api/health")
            assert r_boot.status_code == 200
            assert r_boot.get_json()["status"] == "ok"
            assert r_boot.get_json()["scheduler"]["enabled"] is True
            assert r_boot.get_json()["scheduler"]["running"] is True
            assert r_boot.get_json()["scheduler"]["stale"] is False

            # Simulate last tick 120s ago (> 3 * 20s = 60s) -> degraded, stale=True
            reminder_scheduler.last_run_at = datetime.now(timezone.utc) - timedelta(seconds=120)
            r_stale = client.get("/api/health")
            assert r_stale.status_code == 200
            b_stale = r_stale.get_json()
            assert b_stale["status"] == "degraded"
            assert b_stale["scheduler"]["stale"] is True

            # Simulate fresh tick 5s ago -> back to ok
            reminder_scheduler.last_run_at = datetime.now(timezone.utc) - timedelta(seconds=5)
            r_fresh = client.get("/api/health")
            assert r_fresh.status_code == 200
            assert r_fresh.get_json()["status"] == "ok"
            assert r_fresh.get_json()["scheduler"]["stale"] is False
        finally:
            reminder_scheduler.shutdown_scheduler()


class TestWsgiAndGunicornConfig:
    def test_wsgi_imports_and_builds_in_production_mode(self):
        env = os.environ.copy()
        env.update(
            {
                "APP_ENV": "production",
                "APP_VERSION": "1.2.3-prod",
                "LOG_LEVEL": "WARNING",
                "SECRET_KEY": "prod-secret-value-for-wsgi-check",
                "JWT_SECRET_KEY": "prod-jwt-value-for-wsgi-check",
                "MONGO_URI": "mongodb://localhost:27017",
                "CLIENT_URLS": "https://thunai-web.example.com",
                "SCHEDULER_ENABLED": "false",
            }
        )
        proc = subprocess.run(
            [
                sys.executable,
                "-c",
                "import wsgi; "
                "assert wsgi.app.config['APP_ENV'] == 'production'; "
                "assert wsgi.app.config['DEBUG'] is False; "
                "assert wsgi.app.config['APP_VERSION'] == '1.2.3-prod'; "
                "print('WSGI_OK')",
            ],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
        )
        assert proc.returncode == 0, proc.stderr
        assert "WSGI_OK" in proc.stdout

    def test_gunicorn_conf_port_parsing_and_worker_settings(self):
        spec = importlib.util.spec_from_file_location(
            "gunicorn_conf",
            os.path.join(BACKEND_DIR, "gunicorn.conf.py"),
        )
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        assert mod.workers == 1
        assert mod.threads == 4
        assert mod.preload_app is False
        assert mod.accesslog == "-"
        assert mod.errorlog == "-"

        assert mod.parse_port(None) == 5000
        assert mod.parse_port("") == 5000
        assert mod.parse_port("abc") == 5000
        assert mod.parse_port("0") == 5000
        assert mod.parse_port("70000") == 5000
        assert mod.parse_port("10000") == 10000
        assert mod.parse_port(" 8080 ") == 8080


class TestFrontendConfigHelper:
    def test_resolve_api_config_behavior(self):
        config_js = os.path.join(REPO_ROOT, "frontend", "src", "services", "config.js").replace("\\", "/")
        script = (
            f"import {{ resolveApiConfig }} from 'file:///{config_js}';"
            "import assert from 'node:assert/strict';"
            "assert.deepEqual(resolveApiConfig({ PROD: false }), { baseUrl: '', error: null });"
            "const missing = resolveApiConfig({ PROD: true, VITE_API_URL: '' });"
            "assert.equal(missing.baseUrl, '');"
            "assert.ok(missing.error && missing.error.includes('VITE_API_URL'));"
            "const badProto = resolveApiConfig({ PROD: true, VITE_API_URL: 'http://api.example.com' });"
            "assert.ok(badProto.error);"
            "const ok = resolveApiConfig({ PROD: true, VITE_API_URL: 'https://api.example.com/' });"
            "assert.deepEqual(ok, { baseUrl: 'https://api.example.com', error: null });"
            "console.log('FRONTEND_CONFIG_OK');"
        )
        try:
            proc = subprocess.run(
                ["node", "--input-type=module", "-e", script],
                capture_output=True,
                text=True,
                timeout=15,
            )
        except FileNotFoundError:
            pytest.skip("Node.js executable not installed on PATH")
        assert proc.returncode == 0, proc.stderr
        assert "FRONTEND_CONFIG_OK" in proc.stdout
