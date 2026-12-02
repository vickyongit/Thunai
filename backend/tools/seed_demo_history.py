"""
tools/seed_demo_history.py
==========================
Seed synthetic dose history for a user so adherence charts can be tested
without waiting weeks of real usage.

Usage:
    # Dry run (shows what it will do, writes nothing):
    python tools/seed_demo_history.py --email you@example.com --days 30

    # Actually write the data:
    python tools/seed_demo_history.py --email you@example.com --days 30 --yes

    # Remove seeded data only (never touches real logs):
    python tools/seed_demo_history.py --email you@example.com --remove --yes

Rules:
- Refuses to run without --yes (dry-run mode by default).
- Refuses if the user does not exist or has no active medicines.
- Only writes logs for PAST days (never today or future).
- Realistic mix: ~80% taken, some taken late, some missed.
- Sets seeded=True on each inserted log.
- Sets escalation_status="none" so Step 7 never sends alerts.
- Respects the unique index: skips existing logs, never overwrites real ones.
- --remove deletes ONLY logs with seeded=True for that user.
"""

import argparse
import os
import random
import sys
from datetime import datetime, timezone, timedelta, date

# Allow running from backend/ directory
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

os.environ.setdefault("SCHEDULER_ENABLED", "false")

from app import create_app
from app.utils.timezone import get_app_timezone
from app.extensions import mongo

random.seed(42)  # reproducible


def _get_db():
    return mongo.get_db()


def _find_user(db, email: str):
    return db["users"].find_one({"email": email.lower().strip()})


def _get_medicines(db, user_id: str):
    return list(db["medicines"].find(
        {"user_id": user_id, "deleted_at": None, "is_active": True}
    ))


def _is_scheduled(med: dict, date_str: str, weekday: int) -> bool:
    if med.get("start_date", "") > date_str:
        return False
    end_date = med.get("end_date")
    if end_date and date_str > end_date:
        return False
    rtype = med.get("repeat_type", "daily")
    if rtype == "daily":
        return True
    if rtype == "specific_days":
        return weekday in med.get("days_of_week", [])
    return False


def seed(email: str, days: int, dry_run: bool):
    app = create_app()
    with app.app_context():
        db = _get_db()
        tz = get_app_timezone()
        today = datetime.now(tz).date()

        user = _find_user(db, email)
        if not user:
            print(f"ERROR: User '{email}' not found.")
            sys.exit(1)

        user_id = str(user["_id"])
        medicines = _get_medicines(db, user_id)
        if not medicines:
            print(f"ERROR: User '{email}' has no active medicines.")
            sys.exit(1)

        print(f"User  : {email} ({user_id})")
        print(f"Meds  : {[m['name'] for m in medicines]}")
        print(f"Days  : last {days} days (not including today)")
        print(f"Mode  : {'DRY RUN — no changes' if dry_run else 'WRITING to database'}")
        print()

        inserted = skipped = 0
        col = db["dose_logs"]

        for day_offset in range(days, 0, -1):  # days ago down to 1 (not today)
            d = today - timedelta(days=day_offset)
            d_str = d.isoformat()
            weekday = d.weekday()

            for med in medicines:
                if not _is_scheduled(med, d_str, weekday):
                    continue

                med_id = str(med["_id"])
                snapshot = {
                    "name": med["name"],
                    "dosage": med["dosage"],
                    "pills_per_dose": med["pills_per_dose"],
                    "food_instruction": med.get("food_instruction", "any"),
                }

                for time_str in med.get("times", []):
                    h, m = map(int, time_str.split(":"))
                    from zoneinfo import ZoneInfo
                    local_dt = datetime(d.year, d.month, d.day, h, m, 0, tzinfo=tz)
                    scheduled_at_utc = local_dt.astimezone(timezone.utc)

                    # Decide status: ~80% taken, 15% missed, 5% taken-late
                    roll = random.random()
                    if roll < 0.75:
                        status = "taken"
                        was_late = False
                        taken_at = scheduled_at_utc + timedelta(minutes=random.randint(-2, 3))
                        missed_at = None
                        escalation_status = "none"
                    elif roll < 0.80:
                        status = "taken"
                        was_late = True
                        taken_at = scheduled_at_utc + timedelta(minutes=random.randint(10, 90))
                        missed_at = scheduled_at_utc + timedelta(minutes=5)
                        escalation_status = "none"
                    else:
                        status = "missed"
                        was_late = False
                        taken_at = None
                        missed_at = scheduled_at_utc + timedelta(minutes=5)
                        escalation_status = "none"

                    filter_q = {
                        "user_id": user_id,
                        "medicine_id": med_id,
                        "scheduled_date": d_str,
                        "scheduled_time": time_str,
                    }

                    if dry_run:
                        exists = col.find_one(filter_q, {"_id": 1})
                        if exists:
                            skipped += 1
                            print(f"  SKIP   {d_str} {time_str} {med['name']} (exists)")
                        else:
                            inserted += 1
                            print(f"  INSERT {d_str} {time_str} {med['name']} status={status}")
                    else:
                        # Use update with $setOnInsert to avoid overwriting real logs
                        now = datetime.now(timezone.utc)
                        result = col.update_one(
                            filter_q,
                            {
                                "$setOnInsert": {
                                    **filter_q,
                                    "scheduled_at": scheduled_at_utc,
                                    "status": status,
                                    "taken_at": taken_at,
                                    "was_late": was_late,
                                    "stock_decremented": False,
                                    "missed_at": missed_at,
                                    "escalation_status": escalation_status,
                                    "medicine_snapshot": snapshot,
                                    "seeded": True,
                                    "created_at": now,
                                    "updated_at": now,
                                }
                            },
                            upsert=True,
                        )
                        if result.upserted_id:
                            inserted += 1
                        else:
                            skipped += 1

        print()
        if dry_run:
            print(f"DRY RUN: would insert {inserted} logs, skip {skipped} existing.")
        else:
            print(f"Done: inserted {inserted} new seeded logs, skipped {skipped} existing.")


def remove(email: str, dry_run: bool):
    app = create_app()
    with app.app_context():
        db = _get_db()

        user = _find_user(db, email)
        if not user:
            print(f"ERROR: User '{email}' not found.")
            sys.exit(1)

        user_id = str(user["_id"])
        col = db["dose_logs"]
        count = col.count_documents({"user_id": user_id, "seeded": True})
        print(f"Found {count} seeded logs for '{email}'.")

        if dry_run:
            print("DRY RUN: would delete them. Add --yes to actually delete.")
            return

        result = col.delete_many({"user_id": user_id, "seeded": True})
        print(f"Deleted {result.deleted_count} seeded logs.")


def main():
    parser = argparse.ArgumentParser(description="Seed / remove demo dose history for THUNAI.")
    parser.add_argument("--email", required=True, help="User email address")
    parser.add_argument("--days", type=int, default=30, help="Number of past days to seed (default 30)")
    parser.add_argument("--remove", action="store_true", help="Remove seeded logs instead of inserting")
    parser.add_argument("--yes", action="store_true", help="Actually write/delete (default is dry-run)")
    args = parser.parse_args()

    dry_run = not args.yes

    if args.remove:
        remove(args.email, dry_run)
    else:
        seed(args.email, args.days, dry_run)


if __name__ == "__main__":
    main()
