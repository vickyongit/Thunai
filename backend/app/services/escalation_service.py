"""
Escalation service for missed doses (Step 7).

"No response" means the dose was NOT marked as taken in the app within
ESCALATION_STEP_MINUTES after the previous alert level was sent.
Whether the recipient answered the phone call or read the SMS is NOT tracked in this step.
"""
import os
import logging
from datetime import datetime, timezone, timedelta
from pymongo.errors import DuplicateKeyError

from app.utils.timezone import get_app_timezone
from app.models.dose_log import get_dose_logs_collection
from app.models.contact import get_contacts_collection
from app.models.user import find_user_by_id
from app.models.alert_log import (
    claim_retry_alert,
    count_user_alerts_between,
    delete_alert_by_id,
    find_existing_missed_alert,
    insert_alert_log,
    update_alert_result,
)
from app.services.notification_service import (
    build_missed_dose_message,
    get_alert_provider,
    get_configured_channels,
    mask_phone,
    to_e164,
)

logger = logging.getLogger(__name__)


def _cfg(key: str, default=None):
    try:
        from flask import current_app
        return current_app.config.get(key, default)
    except RuntimeError:
        return os.environ.get(key, default)


def _local_day_bounds_utc(now_utc: datetime) -> tuple[datetime, datetime]:
    """Return (start_utc, end_utc) for the current calendar day in APP_TIMEZONE."""
    tz = get_app_timezone()
    local_now = now_utc.astimezone(tz)
    start_local = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    end_local = start_local + timedelta(days=1)
    return start_local.astimezone(timezone.utc), end_local.astimezone(timezone.utc)


def _refresh_dose_is_still_missed(dose_col, dose_id, now_utc: datetime) -> bool:
    """
    Re-read the dose right before sending an alert.
    If it was taken in the meantime, ensure escalation_status='cancelled' and return False.
    """
    fresh = dose_col.find_one({"_id": dose_id}, {"status": 1, "escalation_status": 1})
    if fresh is None:
        return False
    if fresh.get("status") != "missed" or fresh.get("escalation_status") == "cancelled":
        if fresh.get("escalation_status") != "cancelled":
            dose_col.update_one(
                {"_id": dose_id},
                {
                    "$set": {
                        "escalation_status": "cancelled",
                        "lease_until": None,
                        "updated_at": now_utc,
                    }
                },
            )
        return False
    return True


def process_escalations(now: datetime | None = None, provider=None) -> dict:
    """
    Process all missed doses due for escalation.

    Args:
        now: Optional UTC datetime override for testing.
        provider: Optional notification provider override for testing.

    Returns:
        {"processed": n, "alerts_sent": n, "failed": n, "skipped": n, "cancelled": n, "no_contacts": n}
    """
    if now is None:
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    counts = {
        "processed": 0,
        "alerts_sent": 0,
        "failed": 0,
        "skipped": 0,
        "cancelled": 0,
        "no_contacts": 0,
    }

    dose_col = get_dose_logs_collection()
    contacts_col = get_contacts_collection()

    channels = get_configured_channels()
    step_minutes = int(_cfg("ESCALATION_STEP_MINUTES", 5) or 5)
    max_attempts = int(_cfg("MAX_ALERT_ATTEMPTS", 2) or 2)
    max_per_day = int(_cfg("MAX_ALERTS_PER_USER_PER_DAY", 12) or 12)
    include_med_name = bool(_cfg("ALERT_INCLUDE_MEDICINE_NAME", False))
    default_cc = str(_cfg("DEFAULT_COUNTRY_CODE", "+91") or "+91")
    active_provider = provider or get_alert_provider()

    candidate_query = {
        "status": "missed",
        "escalation_status": {"$in": ["pending", "in_progress"]},
        "$and": [
            {"$or": [{"next_escalation_at": None}, {"next_escalation_at": {"$lte": now}}]},
            {"$or": [{"lease_until": None}, {"lease_until": {"$lte": now}}]},
        ],
    }

    candidate_ids = [
        doc["_id"]
        for doc in dose_col.find(candidate_query, {"_id": 1}, batch_size=50)
    ]

    for cand_id in candidate_ids:
        lease_expiry = now + timedelta(minutes=2)
        dose = dose_col.find_one_and_update(
            {
                "_id": cand_id,
                "status": "missed",
                "escalation_status": {"$in": ["pending", "in_progress"]},
                "$and": [
                    {"$or": [{"next_escalation_at": None}, {"next_escalation_at": {"$lte": now}}]},
                    {"$or": [{"lease_until": None}, {"lease_until": {"$lte": now}}]},
                ],
            },
            {"$set": {"lease_until": lease_expiry, "updated_at": now}},
            return_document=True,
        )
        if dose is None:
            continue

        counts["processed"] += 1
        lease_released = False

        try:
            user_id = dose["user_id"]
            user = find_user_by_id(user_id)

            # Freshly load trusted contacts with notify_on_missed=True
            all_notify_contacts = list(
                contacts_col.find({"user_id": user_id, "notify_on_missed": True})
                .sort([("priority", 1), ("created_at", 1)])
            )
            dose_id_str = str(dose["_id"])

            # Contacts without confirmed consent are skipped ("permission not confirmed")
            # and treated as unavailable when choosing primary/secondary.
            unconsented = [c for c in all_notify_contacts if not c.get("consent_confirmed", False)]
            contacts = [c for c in all_notify_contacts if c.get("consent_confirmed", False)]

            for uc in unconsented:
                uc_id = str(uc["_id"])
                uc_raw = uc.get("phone", "")
                uc_e164 = to_e164(uc_raw, default_country_code=default_cc)
                uc_masked = mask_phone(uc_e164 or str(uc_raw))
                uc_level = int(uc.get("priority", 1) or 1)
                for ch in channels:
                    try:
                        insert_alert_log(
                            user_id=user_id,
                            dose_log_id=dose_id_str,
                            contact_id=uc_id,
                            contact_name=uc.get("name", ""),
                            contact_relationship=uc.get("relationship", ""),
                            phone_masked=uc_masked,
                            channel=ch,
                            level=uc_level,
                            kind="missed_dose",
                            status="skipped",
                            provider=active_provider.name,
                            error="permission not confirmed",
                            now_utc=now,
                            attempt=1,
                        )
                        counts["skipped"] += 1
                    except DuplicateKeyError:
                        pass

            if not contacts:
                dose_col.update_one(
                    {"_id": dose["_id"]},
                    {
                        "$set": {
                            "escalation_status": "no_contacts",
                            "lease_until": None,
                            "updated_at": now,
                        }
                    },
                )
                lease_released = True
                counts["no_contacts"] += 1
                continue

            current_level = int(dose.get("escalation_level", 0) or 0)
            next_level = current_level + 1
            if next_level > len(contacts):
                dose_col.update_one(
                    {"_id": dose["_id"]},
                    {
                        "$set": {
                            "escalation_status": "completed",
                            "lease_until": None,
                            "updated_at": now,
                        }
                    },
                )
                lease_released = True
                continue

            contact = contacts[next_level - 1]
            contact_id = str(contact["_id"])
            contact_name = contact.get("name", "")
            contact_rel = contact.get("relationship", "")

            raw_phone = contact.get("phone", "")
            e164_phone = to_e164(raw_phone, default_country_code=default_cc)
            phone_masked = mask_phone(e164_phone or str(raw_phone))

            has_retryable_failure = False
            cancelled_mid_flight = False

            for ch in channels:
                # Re-read dose status before creating/handling this channel alert
                if not _refresh_dose_is_still_missed(dose_col, dose["_id"], now):
                    lease_released = True
                    cancelled_mid_flight = True
                    counts["cancelled"] += 1
                    break

                # Insert alert_log first (unique partial index prevents duplicates)
                alert_doc = None
                try:
                    alert_doc = insert_alert_log(
                        user_id=user_id,
                        dose_log_id=dose_id_str,
                        contact_id=contact_id,
                        contact_name=contact_name,
                        contact_relationship=contact_rel,
                        phone_masked=phone_masked,
                        channel=ch,
                        level=next_level,
                        kind="missed_dose",
                        status="queued",
                        provider=active_provider.name,
                        now_utc=now,
                        attempt=1,
                    )
                except DuplicateKeyError:
                    existing = find_existing_missed_alert(dose_id_str, contact_id, ch)
                    if existing is None:
                        continue
                    ex_status = existing.get("status")
                    if ex_status in ("sent", "skipped"):
                        continue
                    if ex_status == "failed":
                        if existing.get("attempt", 1) >= max_attempts:
                            continue
                        alert_doc = claim_retry_alert(existing["_id"], max_attempts, now)
                        if alert_doc is None:
                            continue
                    else:
                        alert_doc = existing

                # Validate phone -> skipped ("invalid phone")
                if e164_phone is None:
                    update_alert_result(
                        alert_doc["_id"],
                        status="skipped",
                        error="invalid phone",
                        provider=active_provider.name,
                        now_utc=now,
                    )
                    counts["skipped"] += 1
                    continue

                # Enforce daily limit in APP_TIMEZONE -> skipped ("daily limit")
                day_start_utc, day_end_utc = _local_day_bounds_utc(now)
                today_count = count_user_alerts_between(
                    user_id, day_start_utc, day_end_utc, exclude_id=alert_doc["_id"]
                )
                if today_count >= max_per_day:
                    update_alert_result(
                        alert_doc["_id"],
                        status="skipped",
                        error="daily limit",
                        provider=active_provider.name,
                        now_utc=now,
                    )
                    counts["skipped"] += 1
                    continue

                # Re-read dose status right before sending to catch concurrent late takes
                if not _refresh_dose_is_still_missed(dose_col, dose["_id"], now):
                    delete_alert_by_id(alert_doc["_id"])
                    lease_released = True
                    cancelled_mid_flight = True
                    counts["cancelled"] += 1
                    break

                # Build message & send
                text = build_missed_dose_message(
                    user,
                    dose,
                    include_medicine_name=include_med_name,
                    channel=ch,
                )
                if ch == "voice":
                    send_res = active_provider.send_voice(e164_phone, text)
                else:
                    send_res = active_provider.send_sms(e164_phone, text)

                if send_res.get("ok"):
                    update_alert_result(
                        alert_doc["_id"],
                        status="sent",
                        provider_sid=send_res.get("sid"),
                        error=None,
                        provider=active_provider.name,
                        now_utc=now,
                    )
                    counts["alerts_sent"] += 1
                else:
                    update_alert_result(
                        alert_doc["_id"],
                        status="failed",
                        provider_sid=send_res.get("sid"),
                        error=send_res.get("error") or "send failed",
                        provider=active_provider.name,
                        now_utc=now,
                    )
                    counts["failed"] += 1
                    if alert_doc.get("attempt", 1) < max_attempts:
                        has_retryable_failure = True

            if not cancelled_mid_flight:
                if has_retryable_failure:
                    # Retry on next tick without advancing escalation_level yet
                    dose_col.update_one(
                        {"_id": dose["_id"], "status": "missed"},
                        {
                            "$set": {
                                "escalation_status": "in_progress",
                                "lease_until": None,
                                "updated_at": now,
                            }
                        },
                    )
                else:
                    # All channels resolved (sent, skipped, or exhausted MAX_ALERT_ATTEMPTS)
                    is_last = next_level >= len(contacts)
                    next_status = "completed" if is_last else "in_progress"
                    next_esc_at = None if is_last else (now + timedelta(minutes=step_minutes))
                    dose_col.update_one(
                        {"_id": dose["_id"], "status": "missed"},
                        {
                            "$set": {
                                "escalation_level": next_level,
                                "last_escalated_at": now,
                                "next_escalation_at": next_esc_at,
                                "escalation_status": next_status,
                                "lease_until": None,
                                "updated_at": now,
                            }
                        },
                    )
                lease_released = True

        except Exception as e:
            logger.exception("Error escalating dose %s: %s", dose.get("_id"), e)
        finally:
            if not lease_released:
                try:
                    dose_col.update_one(
                        {"_id": dose["_id"]},
                        {"$set": {"lease_until": None}},
                    )
                except Exception:
                    pass

    return counts
