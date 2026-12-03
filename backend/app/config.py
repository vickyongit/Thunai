import os
import re
import secrets
import logging
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)


def _app_env() -> str:
    raw = os.environ.get("APP_ENV", "development").strip().lower()
    if not raw:
        return "development"
    if raw in ("development", "production"):
        return raw
    logger.warning("Invalid APP_ENV (%r); falling back to 'development'.", raw)
    return "development"


def parse_origins_list(raw) -> list[str]:
    if not raw:
        return []
    if isinstance(raw, (list, tuple)):
        parts = [str(x) for x in raw]
    else:
        parts = str(raw).split(",")
    origins = []
    for part in parts:
        origin = part.strip().rstrip("/")
        if origin and origin not in origins:
            origins.append(origin)
    return origins


_APP_ENV = _app_env()
_AUTO_GENERATED_SECRETS: set[str] = set()


def _secret(name):
    value = (os.environ.get(name) or "").strip()
    if not value:
        if _APP_ENV == "production":
            return ""
        value = secrets.token_hex(32)
        _AUTO_GENERATED_SECRETS.add(name)
        logger.warning(
            "%s is not set. A temporary random key was generated. "
            "Set it in your .env file for persistent sessions.", name
        )
    return value


def _int_env(name, default, minimum=1):
    """Read an integer env-var; fall back to default on bad/negative values."""
    raw = os.environ.get(name, "")
    try:
        val = int(raw)
        if val < minimum:
            raise ValueError("below minimum")
        return val
    except (ValueError, TypeError):
        if raw:
            logger.warning(
                "Invalid value for %s (%r); using default %s.", name, raw, default
            )
        return default


def _bool_env(name, default: bool) -> bool:
    raw = os.environ.get(name, "").strip().lower()
    if raw in ("1", "true", "yes"):
        return True
    if raw in ("0", "false", "no"):
        return False
    if raw:
        logger.warning(
            "Invalid boolean for %s (%r); using default %s.", name, raw, default
        )
    return default


def _channels_env(name, default=("sms",)) -> list:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return list(default)
    allowed = {"sms", "voice"}
    parsed = []
    invalid = []
    for part in raw.split(","):
        ch = part.strip().lower()
        if not ch:
            continue
        if ch in allowed:
            if ch not in parsed:
                parsed.append(ch)
        else:
            invalid.append(ch)
    if invalid:
        logger.warning(
            "Ignoring unsupported channel(s) in %s: %s. Allowed: sms, voice.",
            name, ", ".join(invalid),
        )
    if not parsed:
        logger.warning("No valid channels in %s; using default %s.", name, list(default))
        return list(default)
    return parsed


def _country_code_env(name, default="+91") -> str:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    if re.fullmatch(r"\+\d{1,4}", raw):
        return raw
    logger.warning("Invalid %s (%r); using default %s.", name, raw, default)
    return default


def _alert_provider_env(sid: str, token: str, from_num: str) -> str:
    raw = os.environ.get("ALERT_PROVIDER", "log").strip().lower()
    if not raw:
        return "log"
    if raw not in ("log", "twilio"):
        logger.warning("Invalid ALERT_PROVIDER (%r); falling back to 'log'.", raw)
        return "log"
    if raw == "twilio" and not (sid and token and from_num):
        logger.warning(
            "ALERT_PROVIDER is 'twilio' but TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, "
            "or TWILIO_FROM_NUMBER is missing; falling back to 'log' provider."
        )
        return "log"
    return raw


def _gemini_model_env(name, default="gemini-2.5-flash") -> str:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    if re.fullmatch(r"[A-Za-z0-9._-]+", raw):
        return raw
    logger.warning("Invalid %s (%r); using default %s.", name, raw, default)
    return default


_RAW_MONGO_URI = (os.environ.get("MONGO_URI") or os.environ.get("MONGODB_URI") or "").strip()


_VALID_LOG_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")


def _log_level_env(name: str = "LOG_LEVEL", default: str = "INFO") -> str:
    raw = (os.environ.get(name) or default).strip().upper()
    if raw in _VALID_LOG_LEVELS:
        return raw
    logger.warning("Invalid %s (%r); falling back to '%s'.", name, raw, default)
    return default


class Config:
    APP_ENV = _APP_ENV
    APP_VERSION = (os.environ.get("APP_VERSION") or "dev").strip() or "dev"
    LOG_LEVEL = _log_level_env("LOG_LEVEL", "INFO")
    SECRET_KEY = _secret("SECRET_KEY")
    JWT_SECRET_KEY = _secret("JWT_SECRET_KEY")
    JWT_EXPIRES_HOURS = _int_env("JWT_EXPIRES_HOURS", 24, minimum=1)

    # No credentials in code. Falls back to local MongoDB only in development.
    MONGO_URI = _RAW_MONGO_URI or ("mongodb://localhost:27017" if _APP_ENV != "production" else "")
    DB_NAME = os.environ.get("DB_NAME", "thunai")

    DEBUG = False if _APP_ENV == "production" else _bool_env("FLASK_DEBUG", False)
    CLIENT_URL = os.environ.get("CLIENT_URL", "http://localhost:5173").strip()
    CLIENT_URLS = parse_origins_list(os.environ.get("CLIENT_URLS", ""))
    TRUST_PROXY = _bool_env("TRUST_PROXY", False)
    MAX_CONTENT_LENGTH = _int_env("MAX_CONTENT_LENGTH", 100 * 1024, minimum=1024)

    # ── Rate Limits (Step 12A) ────────────────────────────────────────────────
    RATE_LIMIT_LOGIN_IP_MAX               = _int_env("RATE_LIMIT_LOGIN_IP_MAX", 10, minimum=1)
    RATE_LIMIT_LOGIN_IP_WINDOW_SECONDS    = _int_env("RATE_LIMIT_LOGIN_IP_WINDOW_SECONDS", 900, minimum=1)
    RATE_LIMIT_LOGIN_EMAIL_MAX            = _int_env("RATE_LIMIT_LOGIN_EMAIL_MAX", 5, minimum=1)
    RATE_LIMIT_LOGIN_EMAIL_WINDOW_SECONDS = _int_env("RATE_LIMIT_LOGIN_EMAIL_WINDOW_SECONDS", 900, minimum=1)
    RATE_LIMIT_SIGNUP_IP_MAX              = _int_env("RATE_LIMIT_SIGNUP_IP_MAX", 5, minimum=1)
    RATE_LIMIT_SIGNUP_IP_WINDOW_SECONDS   = _int_env("RATE_LIMIT_SIGNUP_IP_WINDOW_SECONDS", 3600, minimum=1)
    RATE_LIMIT_CHANGE_PASSWORD_MAX        = _int_env("RATE_LIMIT_CHANGE_PASSWORD_MAX", 5, minimum=1)
    RATE_LIMIT_CHANGE_PASSWORD_WINDOW_SECONDS = _int_env("RATE_LIMIT_CHANGE_PASSWORD_WINDOW_SECONDS", 3600, minimum=1)
    RATE_LIMIT_DELETE_ACCOUNT_MAX         = _int_env("RATE_LIMIT_DELETE_ACCOUNT_MAX", 5, minimum=1)
    RATE_LIMIT_DELETE_ACCOUNT_WINDOW_SECONDS = _int_env("RATE_LIMIT_DELETE_ACCOUNT_WINDOW_SECONDS", 3600, minimum=1)
    RATE_LIMIT_EXPORT_MAX                 = _int_env("RATE_LIMIT_EXPORT_MAX", 3, minimum=1)
    RATE_LIMIT_EXPORT_WINDOW_SECONDS      = _int_env("RATE_LIMIT_EXPORT_WINDOW_SECONDS", 86400, minimum=1)

    # Timezone — validated lazily by utils/timezone.py; store raw name here.
    _tz = os.environ.get("APP_TIMEZONE", "Asia/Kolkata")
    APP_TIMEZONE = _tz  # utils/timezone.get_app_timezone() does the actual resolution

    # ── Scheduler ────────────────────────────────────────────────────────────
    SCHEDULER_ENABLED          = _bool_env("SCHEDULER_ENABLED", True)
    SCHEDULER_INTERVAL_SECONDS = _int_env("SCHEDULER_INTERVAL_SECONDS", 60, minimum=10)

    # ── Missed-dose detection ─────────────────────────────────────────────────
    MISSED_AFTER_MINUTES       = _int_env("MISSED_AFTER_MINUTES", 5, minimum=1)
    # Doses missed more than this many minutes ago get escalation_status="stale"
    ESCALATION_MAX_DELAY_MINUTES = _int_env("ESCALATION_MAX_DELAY_MINUTES", 30, minimum=1)

    # ── Family Alerts / Escalation (Step 7) ───────────────────────────────────
    TWILIO_ACCOUNT_SID          = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
    TWILIO_AUTH_TOKEN           = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
    TWILIO_FROM_NUMBER          = os.environ.get("TWILIO_FROM_NUMBER", "").strip()
    ALERT_PROVIDER              = _alert_provider_env(
        TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
    )
    ALERT_CHANNELS              = _channels_env("ALERT_CHANNELS", default=("sms",))
    ESCALATION_STEP_MINUTES     = _int_env("ESCALATION_STEP_MINUTES", 5, minimum=1)
    MAX_ALERT_ATTEMPTS          = _int_env("MAX_ALERT_ATTEMPTS", 2, minimum=1)
    MAX_ALERTS_PER_USER_PER_DAY = _int_env("MAX_ALERTS_PER_USER_PER_DAY", 12, minimum=1)
    DEFAULT_COUNTRY_CODE        = _country_code_env("DEFAULT_COUNTRY_CODE", "+91")
    ALERT_INCLUDE_MEDICINE_NAME = _bool_env("ALERT_INCLUDE_MEDICINE_NAME", False)

    # ── AI Coach (Step 9) ─────────────────────────────────────────────────────
    # Check Google AI Studio for the latest Flash model name.
    GEMINI_API_KEY              = os.environ.get("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL                = _gemini_model_env("GEMINI_MODEL", "gemini-2.5-flash")
    AI_TIMEOUT_SECONDS          = _int_env("AI_TIMEOUT_SECONDS", 10, minimum=1)
    AI_MAX_REFRESHES_PER_DAY    = _int_env("AI_MAX_REFRESHES_PER_DAY", 3, minimum=1)
