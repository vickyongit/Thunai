from flask import Blueprint, current_app, jsonify

from app.extensions import mongo

health_bp = Blueprint("health_bp", __name__)


@health_bp.route("/api/healthz", methods=["GET"])
def healthz():
    """Lightweight liveness probe with no database or external calls."""
    return jsonify({"status": "alive"}), 200


@health_bp.route("/api/health", methods=["GET"])
def health_check():
    """
    Deep readiness/monitoring endpoint.

    Always returns HTTP 200 while the process is alive so the platform does not
    restart-loop when only an external dependency (e.g., MongoDB) is unreachable.
    Reports "status": "ok" | "degraded" in the JSON body.
    """
    try:
        app_version = str(current_app.config.get("APP_VERSION") or "dev")
        app_env = str(current_app.config.get("APP_ENV") or "development")
    except Exception:
        app_version = "dev"
        app_env = "development"

    try:
        db_connected = bool(mongo.is_connected())
    except Exception:
        db_connected = False

    try:
        from app.schedulers.reminder_scheduler import get_status as scheduler_status

        sched = scheduler_status()
    except Exception:
        sched = {
            "enabled": False,
            "running": False,
            "stale": False,
            "started_at": None,
            "last_run_at": None,
            "last_error": None,
        }

    try:
        from app.services.notification_service import (
            get_configured_channels,
            get_effective_provider_name,
        )

        alerts_info = {
            "provider": get_effective_provider_name(),
            "channels": get_configured_channels(),
        }
    except Exception:
        alerts_info = {"provider": "log", "channels": ["sms"]}

    try:
        from app.services.ai_service import get_ai_health_status

        ai_info = get_ai_health_status()
    except Exception:
        ai_info = {"provider": "fallback", "configured": False, "breaker_open": False}

    is_degraded = (not db_connected) or bool(sched.get("stale", False))
    overall_status = "degraded" if is_degraded else "ok"
    db_state = "connected" if db_connected else "disconnected"

    return jsonify(
        {
            "success": True,
            "status": overall_status,
            "version": app_version,
            "env": app_env,
            "database": db_state,
            "scheduler": sched,
            "data": {
                "status": overall_status,
                "service": "thunai-api",
                "version": app_version,
                "env": app_env,
                "database": db_state,
                "scheduler": sched,
                "alerts": alerts_info,
                "ai": ai_info,
            },
            "message": "Service is healthy" if overall_status == "ok" else "Service is degraded",
        }
    ), 200
