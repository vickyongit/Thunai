"""
Delete the throwaway users created by the smoke tests (smoke-*@example.com)
and ALL of their data (medicines, dose logs, contacts, alert logs).

Dry run (only shows what would be deleted):
    python tools/cleanup_smoke_data.py
Really delete:
    python tools/cleanup_smoke_data.py --yes

Run it from the backend/ folder with the venv active.
"""
import os
import sys

# Allow "import app" when running from the tools/ folder
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

SMOKE_EMAIL_REGEX = r"^smoke-[a-z0-9]+-[a-f0-9]{6}@example\.com$"
USER_ID_COLLECTIONS = ["medicines", "dose_logs", "contacts", "alert_logs"]


def cleanup(db, delete=False):
    """Returns a dict of counts. Only touches users whose email matches the smoke-test pattern."""
    users = list(db["users"].find({"email": {"$regex": SMOKE_EMAIL_REGEX}}, {"email": 1}))
    ids = [str(u["_id"]) for u in users]
    counts = {"users": len(users)}
    if not ids:
        return counts
    for name in USER_ID_COLLECTIONS:
        counts[name] = db[name].count_documents({"user_id": {"$in": ids}})
    if delete:
        for name in USER_ID_COLLECTIONS:
            db[name].delete_many({"user_id": {"$in": ids}})
        db["users"].delete_many({"_id": {"$in": [u["_id"] for u in users]}})
    return counts


def main():
    from app import create_app
    from app.extensions import mongo

    delete = "--yes" in sys.argv
    app = create_app({"SCHEDULER_ENABLED": False})
    with app.app_context():
        counts = cleanup(mongo.get_db(), delete=delete)

    verb = "Deleted" if delete else "Would delete (dry run)"
    print(f"\n{verb}:")
    for name, n in counts.items():
        print(f"  {name:12s}: {n}")
    if not delete and counts.get("users"):
        print("\nLooks right? Run again with --yes to actually delete.")
    if not counts.get("users"):
        print("No smoke-test users found. Nothing to do.")


if __name__ == "__main__":
    main()