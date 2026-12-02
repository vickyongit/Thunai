import logging
from datetime import datetime, timezone
from flask import Blueprint, g, jsonify, request

from app.utils.auth import login_required
from app.utils.timezone import get_app_timezone
from app.services import report_service

logger = logging.getLogger(__name__)

reports_bp = Blueprint("reports", __name__, url_prefix="/api/reports")

ALLOWED_DAYS = {7, 14, 30}


def _ok(data, msg="OK", status=200):
    return jsonify({"success": True, "data": data, "message": msg}), status


def _err(code, msg, status):
    return jsonify({"success": False, "error": {"code": code, "message": msg}}), status


def _user_id():
    return str(g.current_user["_id"])


@reports_bp.get("/summary")
@login_required
def get_summary():
    """
    GET /api/reports/summary?days=7&end=YYYY-MM-DD

    days: 7 | 14 | 30 (default 7)
    end:  YYYY-MM-DD in APP_TIMEZONE (default today; future dates clamped to today)
    """
    # ── Parse `days` ──
    days_raw = request.args.get("days", "7")
    try:
        days = int(days_raw)
    except (ValueError, TypeError):
        return _err("INVALID_PARAM", f"'days' must be 7, 14 or 30 (got '{days_raw}').", 400)
    if days not in ALLOWED_DAYS:
        return _err("INVALID_PARAM", f"'days' must be 7, 14 or 30 (got {days}).", 400)

    # ── Parse `end` ──
    tz = get_app_timezone()
    today_str = datetime.now(tz).strftime("%Y-%m-%d")
    end_raw = request.args.get("end", "")

    if end_raw:
        try:
            from datetime import date
            date.fromisoformat(end_raw)  # validates format
        except ValueError:
            return _err("INVALID_PARAM", f"'end' must be YYYY-MM-DD (got '{end_raw}').", 400)
        # Clamp future date to today
        end_str = min(end_raw, today_str)
    else:
        end_str = today_str

    # ── Build report ──
    try:
        tz_name = str(tz)
    except Exception:
        tz_name = "Asia/Kolkata"

    data = report_service.build_summary(
        user_id=_user_id(),
        days=days,
        end_date_str=end_str,
        tz_name=tz_name,
    )

    return _ok(data, f"Adherence report for the last {days} days.")
