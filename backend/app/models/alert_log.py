import logging
from datetime import datetime, timezone
from bson import ObjectId
from bson.errors import InvalidId
from app.extensions import mongo

logger = logging.getLogger(__name__)


def get_alert_logs_collection():
    return mongo.get_db()["alert_logs"]


def create_alert_log_indexes():
    try:
        col = get_alert_logs_collection()
        # Prevent duplicate missed_dose alerts for the same (dose_log_id, contact_id, channel).
        # Test alerts have dose_log_id=None and kind="test", so they are excluded.
        col.create_index(
            [("dose_log_id", 1), ("contact_id", 1), ("channel", 1)],
            unique=True,
            partialFilterExpression={"kind": "missed_dose"},
            name="unique_missed_dose_alert",
        )
        # Fast retrieval of alerts for a user (newest first) and daily limit checks
        col.create_index([("user_id", 1), ("created_at", -1)], name="user_created_at")
        logger.info("alert_logs collection indexes ensured.")
    except Exception as e:
        logger.warning("Could not create alert_logs indexes: %s", e)


def _utc_iso(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat()
    return value


def serialize_alert(doc: dict) -> dict | None:
    if doc is None:
        return None
    return {
        "id": str(doc["_id"]),
        "user_id": doc["user_id"],
        "dose_log_id": doc.get("dose_log_id"),
        "contact_id": doc.get("contact_id"),
        "contact_name": doc.get("contact_name", ""),
        "contact_relationship": doc.get("contact_relationship", ""),
        "phone_masked": doc.get("phone_masked", ""),
        "channel": doc.get("channel", "sms"),
        "level": doc.get("level", 1),
        "kind": doc.get("kind", "missed_dose"),
        "status": doc.get("status", "queued"),
        "provider": doc.get("provider", "log"),
        "provider_sid": doc.get("provider_sid"),
        "error": doc.get("error"),
        "attempt": doc.get("attempt", 1),
        "created_at": _utc_iso(doc.get("created_at")),
        "updated_at": _utc_iso(doc.get("updated_at")),
    }


def insert_alert_log(
    user_id: str,
    dose_log_id: str | None,
    contact_id: str,
    contact_name: str,
    contact_relationship: str,
    phone_masked: str,
    channel: str,
    level: int,
    kind: str,
    status: str,
    provider: str,
    now_utc: datetime | None = None,
    provider_sid: str | None = None,
    error: str | None = None,
    attempt: int = 1,
) -> dict:
    now = now_utc or datetime.now(timezone.utc)
    doc = {
        "user_id": user_id,
        "dose_log_id": dose_log_id,
        "contact_id": contact_id,
        "contact_name": contact_name,
        "contact_relationship": contact_relationship,
        "phone_masked": phone_masked,
        "channel": channel,
        "level": level,
        "kind": kind,
        "status": status,
        "provider": provider,
        "provider_sid": provider_sid,
        "error": error,
        "attempt": attempt,
        "created_at": now,
        "updated_at": now,
    }
    res = get_alert_logs_collection().insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


def find_existing_missed_alert(dose_log_id: str, contact_id: str, channel: str):
    return get_alert_logs_collection().find_one(
        {
            "dose_log_id": dose_log_id,
            "contact_id": contact_id,
            "channel": channel,
            "kind": "missed_dose",
        }
    )


def claim_retry_alert(alert_id, max_attempts: int, now_utc: datetime):
    """Atomically increment attempt and mark queued for a failed alert under max_attempts."""
    return get_alert_logs_collection().find_one_and_update(
        {
            "_id": alert_id,
            "status": "failed",
            "attempt": {"$lt": max_attempts},
        },
        {
            "$inc": {"attempt": 1},
            "$set": {"status": "queued", "error": None, "updated_at": now_utc},
        },
        return_document=True,
    )


def update_alert_result(
    alert_id,
    status: str,
    provider_sid: str | None = None,
    error: str | None = None,
    provider: str | None = None,
    now_utc: datetime | None = None,
):
    now = now_utc or datetime.now(timezone.utc)
    updates = {
        "status": status,
        "provider_sid": provider_sid,
        "error": error,
        "updated_at": now,
    }
    if provider is not None:
        updates["provider"] = provider
    return get_alert_logs_collection().find_one_and_update(
        {"_id": alert_id},
        {"$set": updates},
        return_document=True,
    )


def delete_alert_by_id(alert_id) -> None:
    try:
        oid = alert_id if isinstance(alert_id, ObjectId) else ObjectId(alert_id)
        get_alert_logs_collection().delete_one({"_id": oid})
    except (InvalidId, TypeError):
        pass


def count_user_alerts_between(
    user_id: str,
    start_utc: datetime,
    end_utc: datetime,
    exclude_id=None,
) -> int:
    """Count sent/queued alerts for a user inside a UTC window (for daily limits)."""
    query = {
        "user_id": user_id,
        "status": {"$in": ["sent", "queued"]},
        "created_at": {"$gte": start_utc, "$lt": end_utc},
    }
    if exclude_id is not None:
        query["_id"] = {"$ne": exclude_id}
    return get_alert_logs_collection().count_documents(query)


def count_recent_test_alerts(user_id: str, since_utc: datetime) -> int:
    """Count test alerts sent/attempted by a user since `since_utc` (for hourly rate limit)."""
    return get_alert_logs_collection().count_documents(
        {
            "user_id": user_id,
            "kind": "test",
            "status": {"$in": ["sent", "queued", "failed"]},
            "created_at": {"$gte": since_utc},
        }
    )


def get_user_alerts(user_id: str, limit: int = 20) -> list:
    col = get_alert_logs_collection()
    docs = list(col.find({"user_id": user_id}).sort([("created_at", -1)]).limit(limit))
    return [serialize_alert(d) for d in docs]
