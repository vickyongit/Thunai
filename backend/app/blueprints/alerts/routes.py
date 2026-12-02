import logging
from flask import Blueprint, g, jsonify, request

from app.utils.auth import login_required
from app.models.alert_log import get_user_alerts
from app.services.notification_service import (
    get_configured_channels,
    get_effective_provider_name,
)

logger = logging.getLogger(__name__)

alerts_bp = Blueprint("alerts_bp", __name__, url_prefix="/api/alerts")


def _ok(data, message, status=200):
    return jsonify({"success": True, "data": data, "message": message}), status


def _err(code, message, status):
    return jsonify({"success": False, "error": {"code": code, "message": message}}), status


def _user_id() -> str:
    return str(g.current_user["_id"])


# Database-down and unexpected errors are handled by global handlers in app/__init__.py


@alerts_bp.route("/", methods=["GET"])
@login_required
def list_alerts():
    raw_limit = request.args.get("limit", "20")
    try:
        limit = int(raw_limit)
        if limit < 1:
            raise ValueError
    except (ValueError, TypeError):
        return _err("INVALID_PARAM", "'limit' must be a positive integer (max 100).", 400)

    limit = min(limit, 100)
    alerts = get_user_alerts(_user_id(), limit=limit)
    return _ok(
        {
            "alerts": alerts,
            "provider": get_effective_provider_name(),
            "channels": get_configured_channels(),
        },
        f"{len(alerts)} alert(s) retrieved.",
    )
