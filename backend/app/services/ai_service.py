"""
AI Wellness Coach service (Gemini REST API + safe validation + circuit breaker).

PRIVACY & SAFETY:
- Sends ONLY aggregated numbers from report_service (last 7 days) + optional age band and language.
- NEVER sends emails, phone numbers, names, contacts, medicine names, or user remarks.
- System instruction + output validator enforce safe, non-medical general wellness tips.
"""
import os
import re
import json
import time
import logging
import threading

try:
    import requests
except ImportError:  # allows unit tests with mocked HTTP to run before pip install
    requests = None

from app.utils.timezone import get_app_timezone
from app.services import report_service
from app.services.coach_fallback import build_fallback_tips

logger = logging.getLogger(__name__)

ALLOWED_CATEGORIES = {"routine", "hydration", "activity", "sleep", "nutrition", "family"}
MAX_SUMMARY_LEN = 240
MAX_TITLE_LEN = 60
MAX_TEXT_LEN = 220

BREAKER_FAILURE_THRESHOLD = 3
BREAKER_OPEN_SECONDS = 300  # 5 minutes

SYSTEM_INSTRUCTION = (
    "You are THUNAI, a gentle daily wellness and habit companion.\n"
    "STRICT SAFETY RULES:\n"
    "1. Give general lifestyle and habit tips ONLY: hydration, sleep, light activity, "
    "meal regularity, daily routines that help remember medicines, and staying in touch with family.\n"
    "2. NEVER diagnose any condition, NEVER name or suggest any medicines or supplements, "
    "NEVER advise changing, skipping, doubling, or stopping a dose, and NEVER interpret symptoms.\n"
    "3. If anything sounds urgent, say only to contact a doctor or the local emergency number (112 in India).\n"
    "4. Write in plain text (no HTML, no markdown). Output in the requested language ('en' = English, "
    "'ta' = short, simple everyday Tamil).\n"
    "5. Respond ONLY with JSON matching: "
    '{"summary": string, "tips": [{"title": string, "text": string, '
    '"category": "routine"|"hydration"|"activity"|"sleep"|"nutrition"|"family"}]} '
    "containing 3 or 4 tips. Keep summary <= 240 chars, title <= 60 chars, text <= 220 chars."
)

# Module-level thread-safe circuit breaker state
_breaker_lock = threading.Lock()
_consecutive_failures = 0
_breaker_open_until: float | None = None


def _clock() -> float:
    return time.monotonic()


def _cfg(key: str, default=None):
    try:
        from flask import current_app
        return current_app.config.get(key, default)
    except RuntimeError:
        return os.environ.get(key, default)


def reset_breaker() -> None:
    """Reset circuit breaker state (for tests)."""
    global _consecutive_failures, _breaker_open_until
    with _breaker_lock:
        _consecutive_failures = 0
        _breaker_open_until = None


def is_breaker_open(now_ts: float | None = None) -> bool:
    global _consecutive_failures, _breaker_open_until
    now = _clock() if now_ts is None else now_ts
    with _breaker_lock:
        if _breaker_open_until is None:
            return False
        if now < _breaker_open_until:
            return True
        # Cooldown elapsed -> close breaker and reset count
        _breaker_open_until = None
        _consecutive_failures = 0
        return False


def _record_success() -> None:
    global _consecutive_failures, _breaker_open_until
    with _breaker_lock:
        _consecutive_failures = 0
        _breaker_open_until = None


def _record_failure(now_ts: float | None = None) -> None:
    global _consecutive_failures, _breaker_open_until
    now = _clock() if now_ts is None else now_ts
    with _breaker_lock:
        _consecutive_failures += 1
        if _consecutive_failures >= BREAKER_FAILURE_THRESHOLD:
            _breaker_open_until = now + BREAKER_OPEN_SECONDS
            logger.warning(
                "Gemini circuit breaker opened for %ds after %d consecutive failures.",
                BREAKER_OPEN_SECONDS,
                _consecutive_failures,
            )


def get_ai_health_status(now_ts: float | None = None) -> dict:
    api_key = str(_cfg("GEMINI_API_KEY", "") or "").strip()
    configured = bool(api_key)
    breaker_open = is_breaker_open(now_ts=now_ts)
    provider = "gemini" if (configured and not breaker_open) else "fallback"
    return {
        "provider": provider,
        "configured": configured,
        "breaker_open": breaker_open,
    }


def _age_band(age) -> str | None:
    if isinstance(age, bool) or age is None:
        return None
    try:
        val = int(age)
    except (ValueError, TypeError):
        return None
    if val < 1 or val > 120:
        return None
    if val < 18:
        return "under-18"
    if val < 30:
        return "18-29"
    if val >= 80:
        return "80+"
    decade = (val // 10) * 10
    return f"{decade}-{decade + 9}"


def build_coach_input(user: dict | None, report: dict) -> dict:
    """
    Build a strictly privacy-safe aggregate dict from user metadata and a
    7-day report_service summary. Contains NO PII, NO names, NO medicine names,
    and NO user-typed free text.
    """
    totals = (report or {}).get("totals") or {}
    buckets = (report or {}).get("by_time_of_day") or []

    weakest_bucket = None
    resolved_buckets = [
        b for b in buckets
        if b.get("adherence_percent") is not None and (b.get("taken", 0) + b.get("missed", 0)) > 0
    ]
    if resolved_buckets:
        weakest = min(resolved_buckets, key=lambda b: b["adherence_percent"])
        weakest_bucket = {
            "bucket": weakest["bucket"],
            "adherence_percent": weakest["adherence_percent"],
        }

    lang = "ta" if (user or {}).get("language") == "ta" else "en"

    out = {
        "language": lang,
        "adherence_percent": totals.get("adherence_percent"),
        "on_time_percent": totals.get("on_time_percent"),
        "streak_days": int((report or {}).get("streak_days") or 0),
        "taken_count": int(totals.get("taken") or 0),
        "missed_count": int(totals.get("missed") or 0),
        "weakest_bucket": weakest_bucket,
    }
    band = _age_band((user or {}).get("age"))
    if band is not None:
        out["age_band"] = band
    return out


def _clean_text(value) -> str | None:
    """Strip HTML tags, basic markdown, and control characters."""
    if not isinstance(value, str):
        return None
    # Remove HTML tags
    cleaned = re.sub(r"<[^>]+>", "", value)
    # Strip markdown links [label](url) -> label
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", cleaned)
    # Strip markdown emphasis/code markers and heading hashes
    cleaned = re.sub(r"(\*\*|__|\*|_|`|~~)", "", cleaned)
    cleaned = re.sub(r"(?m)^\s{0,3}#{1,6}\s+", "", cleaned)
    # Replace whitespace control chars (\t, \n, \r) with space; drop other control chars
    cleaned = re.sub(r"[\t\n\r\v\f]+", " ", cleaned)
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", "", cleaned)
    cleaned = " ".join(cleaned.split()).strip()
    return cleaned


def validate_and_clean(raw) -> dict | None:
    """
    Strictly validate and clean Gemini output.
    Returns cleaned {"summary": str, "tips": [...]} or None if anything is invalid.
    """
    if isinstance(raw, str):
        try:
            data = json.loads(raw)
        except ValueError:
            return None
    elif isinstance(raw, dict):
        data = raw
    else:
        return None

    if not isinstance(data, dict):
        return None

    summary = _clean_text(data.get("summary"))
    if not summary or len(summary) > MAX_SUMMARY_LEN:
        return None

    raw_tips = data.get("tips")
    if not isinstance(raw_tips, list) or not (3 <= len(raw_tips) <= 4):
        return None

    cleaned_tips = []
    for item in raw_tips:
        if not isinstance(item, dict):
            return None
        title = _clean_text(item.get("title"))
        text = _clean_text(item.get("text"))
        cat = item.get("category")
        if not isinstance(cat, str):
            return None
        cat_norm = cat.strip().lower()
        if cat_norm not in ALLOWED_CATEGORIES:
            return None
        if not title or len(title) > MAX_TITLE_LEN:
            return None
        if not text or len(text) > MAX_TEXT_LEN:
            return None
        cleaned_tips.append({
            "title": title,
            "text": text,
            "category": cat_norm,
        })

    return {"summary": summary, "tips": cleaned_tips}


def _scrub_secret(msg: str, secret: str) -> str:
    if not secret:
        return msg
    return msg.replace(secret, "[REDACTED]")


def call_gemini(coach_input: dict, now_ts: float | None = None) -> dict | None:
    """
    Call Gemini REST API (generateContent) safely.
    - Returns cleaned dict or None on any missing key, open breaker, timeout, HTTP error, or invalid JSON.
    - Retries at most ONCE, only on HTTP 429 or 5xx, keeping total elapsed time under ~15s.
    - Never exposes API key in URL, logs, or exceptions.
    - Never raises.
    """
    api_key = str(_cfg("GEMINI_API_KEY", "") or "").strip()
    if not api_key:
        return None

    if is_breaker_open(now_ts=now_ts):
        return None

    if requests is None:
        logger.warning("requests package is not installed; falling back from Gemini.")
        return None

    model = str(_cfg("GEMINI_MODEL", "gemini-2.5-flash") or "gemini-2.5-flash").strip()
    timeout_cfg = int(_cfg("AI_TIMEOUT_SECONDS", 10) or 10)
    per_call_timeout = max(1.0, min(float(timeout_cfg), 14.0))

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
        "contents": [
            {
                "role": "user",
                "parts": [{"text": json.dumps(coach_input, ensure_ascii=False)}],
            }
        ],
        "generationConfig": {
            "temperature": 0.6,
            "responseMimeType": "application/json",
        },
    }

    start_mono = time.monotonic()
    total_budget = 14.5

    for attempt in range(2):
        remaining = total_budget - (time.monotonic() - start_mono)
        if remaining <= 0.5:
            break
        req_timeout = min(per_call_timeout, remaining)

        try:
            resp = requests.post(url, headers=headers, json=payload, timeout=req_timeout)
        except Exception as exc:
            safe_err = _scrub_secret(str(exc), api_key)
            logger.warning("Gemini request failed (attempt %d): %s", attempt + 1, safe_err[:180])
            _record_failure(now_ts=now_ts)
            return None

        status = getattr(resp, "status_code", 0)
        if status == 200:
            try:
                body = resp.json()
                text = body["candidates"][0]["content"]["parts"][0]["text"]
            except Exception as exc:
                safe_err = _scrub_secret(str(exc), api_key)
                logger.warning("Unexpected Gemini response envelope: %s", safe_err[:180])
                _record_failure(now_ts=now_ts)
                return None

            cleaned = validate_and_clean(text)
            if cleaned is None:
                logger.warning("Gemini output failed validation; using fallback.")
                _record_failure(now_ts=now_ts)
                return None

            _record_success()
            return cleaned

        # Retry at most once ONLY on 429 or 5xx
        if (status == 429 or 500 <= status < 600) and attempt == 0:
            logger.warning("Gemini HTTP %d; retrying once shortly.", status)
            rem_after = total_budget - (time.monotonic() - start_mono)
            if rem_after > 1.0:
                time.sleep(min(0.4, rem_after - 1.0))
                continue

        logger.warning("Gemini returned HTTP %d; falling back.", status)
        _record_failure(now_ts=now_ts)
        return None

    _record_failure(now_ts=now_ts)
    return None


def generate_coach_content(
    user_id: str,
    user: dict | None,
    language: str,
    date_str: str,
    salt: int = 0,
) -> tuple[str, list, str, bool]:
    """
    Generate coach tips using 7-day adherence summary from report_service.
    Returns (summary, tips, source, gemini_attempted_and_failed).
    """
    tz = get_app_timezone()
    report = report_service.build_summary(
        user_id=user_id,
        days=7,
        end_date_str=date_str,
        tz_name=str(tz),
    )
    coach_input = build_coach_input(user, report)
    coach_input["language"] = "ta" if language == "ta" else "en"

    api_key = str(_cfg("GEMINI_API_KEY", "") or "").strip()
    gemini_failed = False

    if api_key:
        res = call_gemini(coach_input)
        if res is not None:
            return res["summary"], res["tips"], "gemini", False
        gemini_failed = True

    fb = build_fallback_tips(coach_input, date_str=date_str, user_id=user_id, salt=salt)
    return fb["summary"], fb["tips"], "fallback", gemini_failed
