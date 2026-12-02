"""
Database-backed fixed-window rate limiter (`rate_limits` collection).

Survives restarts and multiple worker processes.
Fails open (logs warning and allows request) if the database errors so
a temporary limiter glitch never takes down login/auth.
"""
import logging
from datetime import datetime, timezone
from flask import jsonify
from app.extensions import mongo

logger = logging.getLogger(__name__)


def get_rate_limits_collection():
    return mongo.get_db()["rate_limits"]


def create_rate_limit_indexes():
    try:
        col = get_rate_limits_collection()
        col.create_index([("expireAt", 1)], expireAfterSeconds=0, name="rate_limit_ttl")
        col.create_index([("bucket", 1), ("identifier", 1)], name="bucket_identifier")
        logger.info("rate_limits collection indexes ensured.")
    except Exception as e:
        logger.warning("Could not create rate_limits indexes: %s", e)


def _window_bounds(now: datetime, window_seconds: int) -> tuple[int, int, int, datetime]:
    now_ts = int(now.timestamp())
    win_start = now_ts - (now_ts % window_seconds)
    win_end = win_start + window_seconds
    retry_after = max(1, win_end - now_ts)
    expire_at = datetime.fromtimestamp(win_end + 60, tz=timezone.utc)
    return win_start, win_end, retry_after, expire_at


def _doc_key(bucket: str, identifier: str, win_start: int) -> str:
    return f"{bucket}:{identifier}:{win_start}"


def consume_rate_limit(
    bucket: str,
    identifier: str,
    limit: int,
    window_seconds: int,
    now: datetime | None = None,
) -> tuple[bool, int, int]:
    """
    Atomically increment the counter for (bucket, identifier) in the current fixed window.
    Returns (allowed, remaining, retry_after_seconds).
    Fails open (True, limit, 0) if the DB raises.
    """
    now = now or datetime.now(timezone.utc)
    win_start, _, retry_after, expire_at = _window_bounds(now, window_seconds)
    key = _doc_key(bucket, identifier, win_start)
    try:
        col = get_rate_limits_collection()
        doc = col.find_one_and_update(
            {"_id": key},
            {
                "$inc": {"count": 1},
                "$setOnInsert": {
                    "bucket": bucket,
                    "identifier": identifier,
                    "window_start": win_start,
                    "expireAt": expire_at,
                    "created_at": now,
                },
            },
            upsert=True,
            return_document=True,
        )
        count = int((doc or {}).get("count", 1) or 1)
        if count > limit:
            return False, 0, retry_after
        return True, max(0, limit - count), 0
    except Exception as e:
        logger.warning("Rate limiter error in consume_rate_limit (%s); failing open: %s", bucket, e)
        return True, limit, 0


def check_rate_limit(
    bucket: str,
    identifier: str,
    limit: int,
    window_seconds: int,
    now: datetime | None = None,
) -> tuple[bool, int, int]:
    """
    Read-only check without incrementing (used for failed-login email lockouts).
    Returns (allowed, remaining, retry_after_seconds).
    Fails open on error.
    """
    now = now or datetime.now(timezone.utc)
    win_start, _, retry_after, _ = _window_bounds(now, window_seconds)
    key = _doc_key(bucket, identifier, win_start)
    try:
        doc = get_rate_limits_collection().find_one({"_id": key}, {"count": 1})
        count = int((doc or {}).get("count", 0) or 0)
        if count >= limit:
            return False, 0, retry_after
        return True, max(0, limit - count), 0
    except Exception as e:
        logger.warning("Rate limiter error in check_rate_limit (%s); failing open: %s", bucket, e)
        return True, limit, 0


def increment_rate_limit(
    bucket: str,
    identifier: str,
    limit: int,
    window_seconds: int,
    now: datetime | None = None,
) -> tuple[bool, int, int]:
    """Alias for consume_rate_limit when recording failure events separately."""
    return consume_rate_limit(bucket, identifier, limit, window_seconds, now=now)


def clear_rate_limit(bucket: str, identifier: str) -> None:
    """Clear all windows for (bucket, identifier), e.g., on successful login."""
    try:
        get_rate_limits_collection().delete_many({"bucket": bucket, "identifier": identifier})
    except Exception as e:
        logger.warning("Rate limiter error in clear_rate_limit (%s): %s", bucket, e)


def rate_limit_response(message: str, retry_after_seconds: int):
    """Build a standard 429 JSON response with Retry-After header."""
    resp = jsonify({
        "success": False,
        "error": {
            "code": "RATE_LIMIT",
            "message": message,
            "retry_after_seconds": int(retry_after_seconds),
        },
    })
    resp.status_code = 429
    resp.headers["Retry-After"] = str(int(retry_after_seconds))
    return resp
