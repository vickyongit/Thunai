import logging
from datetime import datetime, timezone
from flask import Blueprint, current_app, g, jsonify

from app.utils.auth import login_required
from app.utils.timezone import get_app_timezone
from app.models.coach_tip import (
    atomic_increment_refresh,
    find_coach_tip,
    update_refreshed_coach_tip,
    upsert_initial_coach_tip,
)
from app.services import ai_service

logger = logging.getLogger(__name__)

coach_bp = Blueprint("coach_bp", __name__, url_prefix="/api/coach")

DISCLAIMER = "General wellness tips, not medical advice. Ask your doctor about your medicines."


def _ok(data, message="OK", status=200):
    return jsonify({"success": True, "data": data, "message": message}), status


def _err(code, message, status):
    return jsonify({"success": False, "error": {"code": code, "message": message}}), status


def _user_id() -> str:
    return str(g.current_user["_id"])


def _user_language() -> str:
    return "ta" if (g.current_user or {}).get("language") == "ta" else "en"


def _today_str() -> str:
    return datetime.now(get_app_timezone()).strftime("%Y-%m-%d")


def _format_coach_payload(doc: dict, max_refreshes: int) -> dict:
    refresh_count = int(doc.get("refresh_count", 0) or 0)
    refreshes_left = max(0, max_refreshes - refresh_count)
    return {
        "date": doc["date"],
        "language": doc["language"],
        "source": doc["source"],
        "summary": doc["summary"],
        "tips": doc["tips"],
        "disclaimer": DISCLAIMER,
        "can_refresh": refreshes_left > 0,
        "refreshes_left": refreshes_left,
    }


# Database-down and unexpected errors are handled by global handlers in app/__init__.py


@coach_bp.route("/today", methods=["GET"])
@login_required
def get_today_tips():
    uid = _user_id()
    today_str = _today_str()
    language = _user_language()
    max_refreshes = int(current_app.config.get("AI_MAX_REFRESHES_PER_DAY", 3) or 3)

    doc = find_coach_tip(uid, today_str, language)
    if doc is None:
        summary, tips, source, _ = ai_service.generate_coach_content(
            user_id=uid,
            user=g.current_user,
            language=language,
            date_str=today_str,
            salt=0,
        )
        doc = upsert_initial_coach_tip(
            user_id=uid,
            date_str=today_str,
            language=language,
            summary=summary,
            tips=tips,
            source=source,
        )

    return _ok(_format_coach_payload(doc, max_refreshes), "Today's coach tips loaded.")


@coach_bp.route("/refresh", methods=["POST"])
@login_required
def refresh_today_tips():
    uid = _user_id()
    today_str = _today_str()
    language = _user_language()
    max_refreshes = int(current_app.config.get("AI_MAX_REFRESHES_PER_DAY", 3) or 3)

    # Ensure an initial document exists before atomically incrementing refresh_count
    doc = find_coach_tip(uid, today_str, language)
    if doc is None:
        summary, tips, source, _ = ai_service.generate_coach_content(
            user_id=uid,
            user=g.current_user,
            language=language,
            date_str=today_str,
            salt=0,
        )
        doc = upsert_initial_coach_tip(
            user_id=uid,
            date_str=today_str,
            language=language,
            summary=summary,
            tips=tips,
            source=source,
        )

    now = datetime.now(timezone.utc)
    incremented = atomic_increment_refresh(
        user_id=uid,
        date_str=today_str,
        language=language,
        max_refreshes=max_refreshes,
        now_utc=now,
    )
    if incremented is None:
        return _err(
            "RATE_LIMIT",
            f"Daily refresh limit reached (max {max_refreshes} per day). Try again tomorrow.",
            429,
        )

    salt = int(incremented.get("refresh_count", 1) or 1)
    summary, tips, source, gemini_failed = ai_service.generate_coach_content(
        user_id=uid,
        user=g.current_user,
        language=language,
        date_str=today_str,
        salt=salt,
    )

    if gemini_failed:
        # Keep the previous tips instead of replacing good tips when Gemini fails
        return _ok(
            _format_coach_payload(incremented, max_refreshes),
            "AI coach is temporarily unavailable; keeping your previous tips.",
        )

    updated = update_refreshed_coach_tip(
        user_id=uid,
        date_str=today_str,
        language=language,
        summary=summary,
        tips=tips,
        source=source,
        now_utc=datetime.now(timezone.utc),
    )
    return _ok(
        _format_coach_payload(updated or incremented, max_refreshes),
        "Coach tips refreshed.",
    )
