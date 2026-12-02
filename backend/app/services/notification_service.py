"""
Notification providers and helpers for THUNAI family alerts.

Supports:
- LogProvider (default / test mode — logs masked lines, sends nothing externally)
- TwilioProvider (SMS + voice via inline TwiML, with strict timeouts and secret scrubbing)
"""
import os
import re
import uuid
import logging
from datetime import datetime, timezone
from xml.sax.saxutils import escape as xml_escape

from app.utils.timezone import get_app_timezone

logger = logging.getLogger(__name__)

_warned_twilio_fallback = False

SMS_MAX_LEN = 159  # strictly under 160 characters
TEST_ALERT_MESSAGE = "THUNAI test: this is a test alert. You are listed as a trusted contact."


def _cfg(key: str, default=None):
    try:
        from flask import current_app
        return current_app.config.get(key, default)
    except RuntimeError:
        return os.environ.get(key, default)


def mask_phone(phone: str | None) -> str:
    """Mask all characters except the last 4 digits (never expose full numbers)."""
    if not phone:
        return ""
    s = str(phone).strip()
    if len(s) <= 4:
        return "*" * len(s)
    return ("*" * (len(s) - 4)) + s[-4:]


def to_e164(phone, default_country_code: str | None = None) -> str | None:
    """
    Normalize a phone number to E.164 format.
    - Keep numbers starting with '+' (after removing spaces and dashes) if valid E.164 digits.
    - A 10-digit number gets DEFAULT_COUNTRY_CODE.
    - A number with leading 0 followed by 10 digits drops the 0 and gets DEFAULT_COUNTRY_CODE.
    - Anything else invalid returns None.
    """
    if phone is None or isinstance(phone, bool) or not isinstance(phone, (str, int)):
        return None

    cleaned = str(phone).strip().replace(" ", "").replace("-", "")
    if not cleaned:
        return None

    cc = default_country_code or _cfg("DEFAULT_COUNTRY_CODE", "+91") or "+91"
    if not re.fullmatch(r"\+\d{1,4}", cc):
        cc = "+91"

    if cleaned.startswith("+"):
        if re.fullmatch(r"\+[1-9]\d{9,14}", cleaned):
            return cleaned
        return None

    if re.fullmatch(r"\d{10}", cleaned):
        return f"{cc}{cleaned}"

    if re.fullmatch(r"0\d{10}", cleaned):
        return f"{cc}{cleaned[1:]}"

    return None


def _format_dose_time(dose: dict) -> str:
    tz = get_app_timezone()
    scheduled_at = dose.get("scheduled_at")
    if isinstance(scheduled_at, str):
        try:
            scheduled_at = datetime.fromisoformat(scheduled_at.replace("Z", "+00:00"))
        except ValueError:
            scheduled_at = None

    if isinstance(scheduled_at, datetime):
        if scheduled_at.tzinfo is None:
            scheduled_at = scheduled_at.replace(tzinfo=timezone.utc)
        local_dt = scheduled_at.astimezone(tz)
        return local_dt.strftime("%I:%M %p").lstrip("0")

    # Fallback if scheduled_at is absent: parse HH:MM scheduled_time
    raw_time = dose.get("scheduled_time", "")
    if raw_time and ":" in raw_time:
        try:
            h, m = map(int, raw_time.split(":")[:2])
            suffix = "AM" if h < 12 else "PM"
            h12 = h % 12 or 12
            return f"{h12}:{m:02d} {suffix}"
        except ValueError:
            pass
    return raw_time or "the scheduled time"


def _first_name(user: dict | None) -> str:
    raw = ((user or {}).get("name") or "").strip()
    if not raw:
        return "Your family member"
    return raw.split()[0]


def build_missed_dose_message(
    user: dict | None,
    dose: dict,
    include_medicine_name: bool = False,
    channel: str = "sms",
) -> str:
    """
    Build the alert message for a missed dose.
    - Time is formatted in APP_TIMEZONE.
    - Medicine name is included ONLY when `include_medicine_name` is True.
    - SMS messages are guaranteed to stay under 160 characters.
    - Voice messages are plain spoken sentences.
    """
    first = _first_name(user)
    time_str = _format_dose_time(dose or {})
    med_name = ""
    if include_medicine_name:
        snap = (dose or {}).get("medicine_snapshot") or {}
        med_name = (snap.get("name") or (dose or {}).get("name") or "").strip()

    if channel == "voice":
        if include_medicine_name and med_name:
            return (
                f"Hello. This is a Thunai health alert. "
                f"{first} missed their {med_name} dose scheduled at {time_str}. "
                f"Please check on them."
            )
        return (
            f"Hello. This is a Thunai health alert. "
            f"{first} missed a medicine dose scheduled at {time_str}. "
            f"Please check on them."
        )

    # SMS (must stay < 160 chars)
    if include_medicine_name and med_name:
        prefix = "THUNAI alert: "
        mid = " missed "
        suffix = f" scheduled at {time_str}. Please check on them."
        msg = f"{prefix}{first}{mid}{med_name}{suffix}"
        if len(msg) > SMS_MAX_LEN:
            # First trim first_name if unusually long (max 25 chars)
            if len(first) > 25:
                first = first[:22] + "..."
            avail_med = SMS_MAX_LEN - len(prefix) - len(first) - len(mid) - len(suffix)
            if avail_med >= 4:
                if len(med_name) > avail_med:
                    med_name = med_name[: avail_med - 3].rstrip() + "..."
                msg = f"{prefix}{first}{mid}{med_name}{suffix}"
            else:
                msg = f"{prefix}{first} missed a medicine dose scheduled at {time_str}. Please check on them."
    else:
        suffix = f" missed a medicine dose scheduled at {time_str}. Please check on them."
        prefix = "THUNAI alert: "
        max_first = SMS_MAX_LEN - len(prefix) - len(suffix)
        if len(first) > max_first and max_first >= 4:
            first = first[: max_first - 3].rstrip() + "..."
        msg = f"{prefix}{first}{suffix}"

    if len(msg) > SMS_MAX_LEN:
        msg = msg[: SMS_MAX_LEN - 3].rstrip() + "..."
    return msg


class LogProvider:
    """Safe default provider that logs masked alert lines without sending anything externally."""

    name = "log"

    def send_sms(self, to: str, text: str) -> dict:
        sid = f"log-{uuid.uuid4()}"
        logger.info("[ALERT:LOG] channel=sms to=%s sid=%s len=%d", mask_phone(to), sid, len(text or ""))
        return {"ok": True, "sid": sid, "error": None}

    def send_voice(self, to: str, text: str) -> dict:
        sid = f"log-{uuid.uuid4()}"
        logger.info("[ALERT:LOG] channel=voice to=%s sid=%s len=%d", mask_phone(to), sid, len(text or ""))
        return {"ok": True, "sid": sid, "error": None}


class TwilioProvider:
    """Twilio SMS and inline-TwiML voice provider with timeouts and secret scrubbing."""

    name = "twilio"

    def __init__(self, account_sid: str, auth_token: str, from_number: str, timeout: float = 10.0):
        self.account_sid = account_sid
        self.auth_token = auth_token
        self.from_number = from_number
        self.timeout = timeout

    def _client(self):
        from twilio.rest import Client
        from twilio.http.http_client import TwilioHttpClient

        http_client = TwilioHttpClient(timeout=self.timeout)
        return Client(self.account_sid, self.auth_token, http_client=http_client)

    def _safe_error(self, exc: Exception, to: str | None = None) -> str:
        raw = getattr(exc, "msg", None) or str(exc) or exc.__class__.__name__
        for secret in (self.account_sid, self.auth_token, self.from_number, to):
            if secret:
                raw = raw.replace(secret, "[REDACTED]")
        raw = " ".join(raw.split())
        return raw[:180]

    def send_sms(self, to: str, text: str) -> dict:
        try:
            client = self._client()
            msg = client.messages.create(to=to, from_=self.from_number, body=text)
            logger.info("[ALERT:TWILIO] channel=sms to=%s sid=%s", mask_phone(to), msg.sid)
            return {"ok": True, "sid": msg.sid, "error": None}
        except Exception as exc:
            err = self._safe_error(exc, to=to)
            logger.warning("[ALERT:TWILIO] sms failed to=%s err=%s", mask_phone(to), err)
            return {"ok": False, "sid": None, "error": err}

    def send_voice(self, to: str, text: str) -> dict:
        try:
            escaped = xml_escape(text or "")
            twiml = (
                f'<Response>'
                f'<Say voice="Polly.Joanna"><prosody rate="slow">{escaped}</prosody></Say>'
                f'<Pause length="1"/>'
                f'<Say voice="Polly.Joanna"><prosody rate="slow">{escaped}</prosody></Say>'
                f'</Response>'
            )
            client = self._client()
            call = client.calls.create(to=to, from_=self.from_number, twiml=twiml)
            logger.info("[ALERT:TWILIO] channel=voice to=%s sid=%s", mask_phone(to), call.sid)
            return {"ok": True, "sid": call.sid, "error": None}
        except Exception as exc:
            err = self._safe_error(exc, to=to)
            logger.warning("[ALERT:TWILIO] voice failed to=%s err=%s", mask_phone(to), err)
            return {"ok": False, "sid": None, "error": err}


def get_alert_provider():
    """
    Return the configured alert provider (`TwilioProvider` or `LogProvider`).
    If ALERT_PROVIDER is 'twilio' but any credential is missing, logs ONE warning
    and falls back to LogProvider without raising.
    """
    global _warned_twilio_fallback

    provider_name = str(_cfg("ALERT_PROVIDER", "log") or "log").strip().lower()
    if provider_name == "twilio":
        sid = str(_cfg("TWILIO_ACCOUNT_SID", "") or "").strip()
        token = str(_cfg("TWILIO_AUTH_TOKEN", "") or "").strip()
        from_num = str(_cfg("TWILIO_FROM_NUMBER", "") or "").strip()
        if sid and token and from_num:
            return TwilioProvider(sid, token, from_num)
        if not _warned_twilio_fallback:
            _warned_twilio_fallback = True
            logger.warning(
                "ALERT_PROVIDER is 'twilio' but credentials are incomplete; "
                "falling back to 'log' provider."
            )
    return LogProvider()


def get_effective_provider_name() -> str:
    return get_alert_provider().name


def get_configured_channels() -> list[str]:
    channels = _cfg("ALERT_CHANNELS", ["sms"])
    if isinstance(channels, str):
        parsed = [c.strip().lower() for c in channels.split(",") if c.strip().lower() in ("sms", "voice")]
        return parsed or ["sms"]
    if isinstance(channels, (list, tuple)):
        parsed = [str(c).strip().lower() for c in channels if str(c).strip().lower() in ("sms", "voice")]
        return parsed or ["sms"]
    return ["sms"]
