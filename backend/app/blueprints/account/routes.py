import json
import logging
from datetime import datetime, timezone
from flask import Blueprint, Response, current_app, g, jsonify, request

from app.utils.auth import login_required
from app.utils.rate_limit import consume_rate_limit, rate_limit_response
from app.services.auth_service import verify_password
from app.models.user import get_users_collection, serialize_user
from app.models.contact import get_contacts_collection, serialize_contact
from app.models.medicine import get_medicines_collection, serialize_medicine
from app.models.dose_log import get_dose_logs_collection, serialize_dose
from app.models.alert_log import get_alert_logs_collection, serialize_alert
from app.models.coach_tip import get_coach_tips_collection

logger = logging.getLogger(__name__)

account_bp = Blueprint("account_bp", __name__, url_prefix="/api/account")

EXPORT_MAX_DOSES = 5000
EXPORT_MAX_ALERTS = 2000
EXPORT_MAX_COACH_TIPS = 365


def _ok(data, message, status=200):
    return jsonify({"success": True, "data": data, "message": message}), status


def _err(code, message, status):
    return jsonify({"success": False, "error": {"code": code, "message": message}}), status


def _iso(val):
    if isinstance(val, datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=timezone.utc)
        return val.astimezone(timezone.utc).isoformat()
    return val


# Database-down and unexpected errors are handled by global handlers in app/__init__.py


@account_bp.route("", methods=["DELETE"])
@login_required
def delete_account():
    user = g.current_user
    uid = str(user["_id"])

    cfg = current_app.config
    limit = int(cfg.get("RATE_LIMIT_DELETE_ACCOUNT_MAX", 5) or 5)
    win = int(cfg.get("RATE_LIMIT_DELETE_ACCOUNT_WINDOW_SECONDS", 3600) or 3600)
    allowed, _, retry_after = consume_rate_limit("delete_account", uid, limit, win)
    if not allowed:
        return rate_limit_response("Too many account deletion attempts. Please try again later.", retry_after)

    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return _err("VALIDATION_ERROR", "Request body must be a JSON object.", 400)

    pw_input = data.get("password") if isinstance(data.get("password"), str) else ""
    pw_hash = user.get("password_hash")

    if pw_hash:
        if not pw_input:
            return _err("VALIDATION_ERROR", "Password is required to delete your account.", 400)
        if not verify_password(pw_input, pw_hash):
            return _err("INVALID_PASSWORD", "Password is incorrect.", 401)
    else:
        # Passwordless account (e.g., future OAuth): require exact confirmation text "DELETE"
        if pw_input != "DELETE":
            return _err("VALIDATION_ERROR", 'Type "DELETE" to confirm account deletion.', 400)

    # Delete child collections first (filtered strictly by user_id), then user LAST
    # so retries after a partial failure remain idempotent and safe.
    deleted = {}
    deleted["dose_logs"] = get_dose_logs_collection().delete_many({"user_id": uid}).deleted_count
    deleted["medicines"] = get_medicines_collection().delete_many({"user_id": uid}).deleted_count
    deleted["contacts"] = get_contacts_collection().delete_many({"user_id": uid}).deleted_count
    deleted["alert_logs"] = get_alert_logs_collection().delete_many({"user_id": uid}).deleted_count
    deleted["coach_tips"] = get_coach_tips_collection().delete_many({"user_id": uid}).deleted_count
    deleted["user"] = get_users_collection().delete_one({"_id": user["_id"]}).deleted_count

    return _ok({"deleted": deleted}, "Account and all associated data deleted permanently.")


@account_bp.route("/export", methods=["GET"])
@login_required
def export_data():
    user = g.current_user
    uid = str(user["_id"])

    cfg = current_app.config
    limit = int(cfg.get("RATE_LIMIT_EXPORT_MAX", 3) or 3)
    win = int(cfg.get("RATE_LIMIT_EXPORT_WINDOW_SECONDS", 86400) or 86400)
    allowed, _, retry_after = consume_rate_limit("export_data", uid, limit, win)
    if not allowed:
        return rate_limit_response("Daily data export limit reached. Please try again tomorrow.", retry_after)

    profile = serialize_user(user)
    profile["terms_accepted_at"] = _iso(user.get("terms_accepted_at"))
    profile["terms_version"] = user.get("terms_version")
    profile["updated_at"] = _iso(user.get("updated_at"))

    meds_docs = list(get_medicines_collection().find({"user_id": uid}).sort("name", 1))
    medicines = []
    for m in meds_docs:
        item = serialize_medicine(m)
        item["deleted_at"] = _iso(m.get("deleted_at"))
        medicines.append(item)

    contacts_docs = list(
        get_contacts_collection().find({"user_id": uid}).sort([("priority", 1), ("created_at", 1)])
    )
    contacts = [serialize_contact(c) for c in contacts_docs]

    dose_docs = list(
        get_dose_logs_collection()
        .find({"user_id": uid})
        .sort([("scheduled_at", -1)])
        .limit(EXPORT_MAX_DOSES)
    )
    dose_logs = [serialize_dose(d) for d in dose_docs]

    alert_docs = list(
        get_alert_logs_collection()
        .find({"user_id": uid})
        .sort([("created_at", -1)])
        .limit(EXPORT_MAX_ALERTS)
    )
    alert_logs = [serialize_alert(a) for a in alert_docs]

    tip_docs = list(
        get_coach_tips_collection()
        .find({"user_id": uid})
        .sort([("date", -1)])
        .limit(EXPORT_MAX_COACH_TIPS)
    )
    coach_tips = [
        {
            "date": t.get("date"),
            "language": t.get("language"),
            "source": t.get("source"),
            "summary": t.get("summary"),
            "tips": t.get("tips", []),
            "created_at": _iso(t.get("created_at")),
        }
        for t in tip_docs
    ]

    payload = {
        "success": True,
        "data": {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "profile": profile,
            "medicines": medicines,
            "contacts": contacts,
            "dose_logs": dose_logs,
            "alert_logs": alert_logs,
            "coach_tips": coach_tips,
            "caps": {
                "dose_logs": EXPORT_MAX_DOSES,
                "alert_logs": EXPORT_MAX_ALERTS,
                "coach_tips": EXPORT_MAX_COACH_TIPS,
            },
        },
        "message": "Data export generated.",
    }

    return Response(
        json.dumps(payload, indent=2),
        status=200,
        mimetype="application/json",
        headers={
            "Content-Disposition": 'attachment; filename="thunai-data-export.json"',
        },
    )
