import logging
from datetime import datetime, timezone
from pymongo.errors import DuplicateKeyError
from app.extensions import mongo

logger = logging.getLogger(__name__)


def get_coach_tips_collection():
    return mongo.get_db()["coach_tips"]


def create_coach_tip_indexes():
    try:
        col = get_coach_tips_collection()
        col.create_index(
            [("user_id", 1), ("date", 1), ("language", 1)],
            unique=True,
            name="unique_user_date_language",
        )
        logger.info("coach_tips collection indexes ensured.")
    except Exception as e:
        logger.warning("Could not create coach_tips indexes: %s", e)


def find_coach_tip(user_id: str, date_str: str, language: str):
    return get_coach_tips_collection().find_one(
        {"user_id": user_id, "date": date_str, "language": language}
    )


def upsert_initial_coach_tip(
    user_id: str,
    date_str: str,
    language: str,
    summary: str,
    tips: list,
    source: str,
    now_utc: datetime | None = None,
) -> dict:
    """
    Atomically store today's initial tips via $setOnInsert.
    If two concurrent requests race, DuplicateKeyError falls back to reading the winner.
    """
    col = get_coach_tips_collection()
    now = now_utc or datetime.now(timezone.utc)
    filter_q = {"user_id": user_id, "date": date_str, "language": language}
    update_q = {
        "$setOnInsert": {
            "user_id": user_id,
            "date": date_str,
            "language": language,
            "summary": summary,
            "tips": tips,
            "source": source,
            "refresh_count": 0,
            "created_at": now,
            "updated_at": now,
        }
    }
    try:
        doc = col.find_one_and_update(
            filter_q,
            update_q,
            upsert=True,
            return_document=True,
        )
        if doc is None:
            doc = find_coach_tip(user_id, date_str, language)
        return doc
    except DuplicateKeyError:
        return find_coach_tip(user_id, date_str, language)


def atomic_increment_refresh(
    user_id: str,
    date_str: str,
    language: str,
    max_refreshes: int,
    now_utc: datetime | None = None,
):
    """
    Atomically increment refresh_count only if it is below max_refreshes.
    Returns updated doc, or None if the daily limit has been reached (or missing).
    """
    now = now_utc or datetime.now(timezone.utc)
    return get_coach_tips_collection().find_one_and_update(
        {
            "user_id": user_id,
            "date": date_str,
            "language": language,
            "refresh_count": {"$lt": max_refreshes},
        },
        {
            "$inc": {"refresh_count": 1},
            "$set": {"updated_at": now},
        },
        return_document=True,
    )


def update_refreshed_coach_tip(
    user_id: str,
    date_str: str,
    language: str,
    summary: str,
    tips: list,
    source: str,
    now_utc: datetime | None = None,
):
    now = now_utc or datetime.now(timezone.utc)
    return get_coach_tips_collection().find_one_and_update(
        {"user_id": user_id, "date": date_str, "language": language},
        {
            "$set": {
                "summary": summary,
                "tips": tips,
                "source": source,
                "updated_at": now,
            }
        },
        return_document=True,
    )
