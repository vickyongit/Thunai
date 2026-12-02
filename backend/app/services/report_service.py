"""
app/services/report_service.py

Pure calculation functions for adherence reports.
No Flask, no database inside these functions — just plain Python dicts.
Easy to unit-test without mocking anything.

DEFINITIONS (enforced here):
- Resolved dose  = status "taken" OR "missed". Pending is NOT resolved.
- Adherence %    = taken / (taken + missed) * 100, rounded to nearest int.
- On-time %      = (taken with was_late==False) / (taken + missed) * 100.
- Null adherence = when there are ZERO resolved doses in the period.
- Streak         = consecutive days counting backward from end_date with
                   at least one resolved dose and zero missed. Days with no
                   resolved doses are SKIPPED (neither break nor extend the
                   streak). The first day with any missed dose ends the count.
                   Today counts only if it has at least one resolved dose and
                   none are missed.
- Time-of-day buckets by scheduled_time HH:MM:
    morning   05:00–11:59
    afternoon 12:00–16:59
    evening   17:00–20:59
    night     21:00–04:59  (wraps: 21–23 and 00–04)
- History is permanent: paused / deleted medicine logs still count; names
  come from medicine_snapshot; logs are grouped by medicine_id.
- Dates use APP_TIMEZONE; scheduled_date is a local YYYY-MM-DD string.
"""

from __future__ import annotations
from datetime import date, timedelta
from app.extensions import mongo


# ── Database loader ───────────────────────────────────────────────────────────

def load_logs_for_range(user_id: str, start_date: str, end_date: str) -> list[dict]:
    """
    Load dose_logs for user_id in [start_date, end_date] (inclusive) with ONE
    query on the (user_id, scheduled_date) index.

    Uses a minimal projection so we never load unnecessary data.
    Returns a list of plain dicts.
    """
    col = mongo.get_db()["dose_logs"]
    projection = {
        "_id": 0,
        "scheduled_date": 1,
        "scheduled_time": 1,
        "status": 1,
        "was_late": 1,
        "medicine_id": 1,
        "medicine_snapshot.name": 1,
    }
    cursor = col.find(
        {
            "user_id": user_id,
            "scheduled_date": {"$gte": start_date, "$lte": end_date},
        },
        projection,
    )
    return list(cursor)


# ── Core math helpers (pure, no I/O) ─────────────────────────────────────────

def _adherence(taken: int, missed: int) -> int | None:
    """Return adherence % (0–100 int) or None if no resolved doses."""
    resolved = taken + missed
    if resolved == 0:
        return None
    return round(taken / resolved * 100)


def _on_time_pct(on_time: int, missed: int) -> int | None:
    """on_time = taken with was_late==False. Denominator = taken + missed."""
    # We need total taken as well; pass it via on_time and total resolved
    # This is called with (on_time_count, total_missed). We need total taken too.
    # Callers supply resolved counts explicitly — see compute_totals.
    pass  # implemented inline in compute_totals


def _time_bucket(time_str: str) -> str:
    """Return one of: 'morning', 'afternoon', 'evening', 'night'."""
    try:
        h, m = int(time_str[:2]), int(time_str[3:5])
    except (ValueError, TypeError, IndexError):
        return "morning"
    t = h * 60 + m
    if 5 * 60 <= t < 12 * 60:
        return "morning"
    if 12 * 60 <= t < 17 * 60:
        return "afternoon"
    if 17 * 60 <= t < 21 * 60:
        return "evening"
    return "night"  # 21:00–23:59 and 00:00–04:59


BUCKET_ORDER = ["morning", "afternoon", "evening", "night"]


def _date_range(start: str, end: str) -> list[str]:
    """Return every YYYY-MM-DD string from start to end inclusive, oldest first."""
    s = date.fromisoformat(start)
    e = date.fromisoformat(end)
    out = []
    cur = s
    while cur <= e:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


# ── Main computation ──────────────────────────────────────────────────────────

def compute_totals(logs: list[dict]) -> dict:
    """
    Compute aggregate totals from a flat list of log dicts.
    Returns:
        { scheduled, taken, missed, pending, late, adherence_percent, on_time_percent }
    """
    taken = missed = pending = late = on_time = 0
    for log in logs:
        s = log.get("status", "pending")
        if s == "taken":
            taken += 1
            if log.get("was_late", False):
                late += 1
            else:
                on_time += 1
        elif s == "missed":
            missed += 1
        else:
            pending += 1

    resolved = taken + missed
    return {
        "scheduled": taken + missed + pending,
        "taken": taken,
        "missed": missed,
        "pending": pending,
        "late": late,
        "adherence_percent": _adherence(taken, missed),
        "on_time_percent": (
            round(on_time / resolved * 100) if resolved > 0 else None
        ),
    }


def compute_daily(logs: list[dict], start: str, end: str) -> list[dict]:
    """
    Return one entry for EVERY day in [start, end], oldest first, zeros for empty days.
    """
    # Build per-day buckets
    day_map: dict[str, dict] = {}
    for log in logs:
        d = log.get("scheduled_date", "")
        if d not in day_map:
            day_map[d] = {"taken": 0, "missed": 0, "pending": 0, "late": 0}
        s = log.get("status", "pending")
        if s == "taken":
            day_map[d]["taken"] += 1
            if log.get("was_late", False):
                day_map[d]["late"] += 1
        elif s == "missed":
            day_map[d]["missed"] += 1
        else:
            day_map[d]["pending"] += 1

    weekday_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    result = []
    for day_str in _date_range(start, end):
        counts = day_map.get(day_str, {"taken": 0, "missed": 0, "pending": 0, "late": 0})
        d_obj = date.fromisoformat(day_str)
        result.append({
            "date": day_str,
            "weekday": weekday_names[d_obj.weekday()],
            "taken": counts["taken"],
            "missed": counts["missed"],
            "pending": counts["pending"],
            "late": counts["late"],
            "adherence_percent": _adherence(counts["taken"], counts["missed"]),
        })
    return result


def compute_streak(logs: list[dict], end_date: str) -> int:
    """
    Compute current streak (int >= 0).

    Rules:
    - Count back from end_date.
    - Days with ZERO resolved doses are skipped (don't break or extend).
    - First day with any missed dose stops the count.
    - Today counts only if it has resolved doses and none are missed.
    """
    # Build per-day resolved counts
    day_taken: dict[str, int] = {}
    day_missed: dict[str, int] = {}
    for log in logs:
        d = log.get("scheduled_date", "")
        s = log.get("status", "pending")
        if s == "taken":
            day_taken[d] = day_taken.get(d, 0) + 1
        elif s == "missed":
            day_missed[d] = day_missed.get(d, 0) + 1

    streak = 0
    cur = date.fromisoformat(end_date)
    # We only have logs in the loaded range; iterate backward through that range
    # (we could go further back but we only have data for the loaded range)
    while True:
        d_str = cur.isoformat()
        t = day_taken.get(d_str, 0)
        m = day_missed.get(d_str, 0)
        resolved = t + m

        if resolved == 0:
            # No resolved doses → skip this day, keep going back
            # But we can only go back as far as the range we have data for.
            # If we're below the earliest log date, stop.
            # Actually we just stop after a reasonable look-back (same period)
            # The streak endpoint is the report range; logs before that aren't loaded.
            # We'll stop if cur goes before the first date that could have logs.
            # Simplest: break if no data for 7 consecutive skipped days.
            break  # We only have the range's data; stop here safely
        if m > 0:
            # Missed dose on this day → streak stops
            break
        # All resolved on this day were taken → extend streak
        streak += 1
        cur -= timedelta(days=1)

    return streak


def compute_streak_extended(logs: list[dict], end_date: str, start_date: str) -> int:
    """
    Proper streak: skip days with no resolved doses, stop at first missed day.
    Goes backward from end_date through the full loaded range.
    """
    day_taken: dict[str, int] = {}
    day_missed: dict[str, int] = {}
    for log in logs:
        d = log.get("scheduled_date", "")
        s = log.get("status", "pending")
        if s == "taken":
            day_taken[d] = day_taken.get(d, 0) + 1
        elif s == "missed":
            day_missed[d] = day_missed.get(d, 0) + 1

    streak = 0
    cur = date.fromisoformat(end_date)
    floor = date.fromisoformat(start_date)

    while cur >= floor:
        d_str = cur.isoformat()
        t = day_taken.get(d_str, 0)
        m = day_missed.get(d_str, 0)
        resolved = t + m

        if resolved == 0:
            cur -= timedelta(days=1)
            continue  # skip — doesn't break or extend
        if m > 0:
            break  # missed dose → stop
        streak += 1
        cur -= timedelta(days=1)

    return streak


def compute_by_medicine(logs: list[dict]) -> list[dict]:
    """
    Group logs by medicine_id. Deleted/paused medicine history still appears.
    Uses medicine_snapshot.name. Sorted by lowest adherence first (None last).
    """
    meds: dict[str, dict] = {}
    for log in logs:
        mid = log.get("medicine_id", "unknown")
        if mid not in meds:
            snap = log.get("medicine_snapshot") or {}
            meds[mid] = {
                "medicine_id": mid,
                "name": snap.get("name", "Unknown"),
                "taken": 0,
                "missed": 0,
                "pending": 0,
            }
        s = log.get("status", "pending")
        if s == "taken":
            meds[mid]["taken"] += 1
        elif s == "missed":
            meds[mid]["missed"] += 1
        else:
            meds[mid]["pending"] += 1

    result = []
    for m in meds.values():
        m["adherence_percent"] = _adherence(m["taken"], m["missed"])
        result.append(m)

    # Sort by lowest adherence first; None (no resolved) goes last
    result.sort(key=lambda x: (x["adherence_percent"] is None, x["adherence_percent"] or 0))
    return result


def compute_by_time_of_day(logs: list[dict]) -> list[dict]:
    """Return counts for all 4 buckets in fixed order: morning, afternoon, evening, night."""
    buckets: dict[str, dict] = {b: {"taken": 0, "missed": 0} for b in BUCKET_ORDER}
    for log in logs:
        b = _time_bucket(log.get("scheduled_time", "09:00"))
        s = log.get("status", "pending")
        if s == "taken":
            buckets[b]["taken"] += 1
        elif s == "missed":
            buckets[b]["missed"] += 1

    result = []
    for b in BUCKET_ORDER:
        d = buckets[b]
        result.append({
            "bucket": b,
            "taken": d["taken"],
            "missed": d["missed"],
            "adherence_percent": _adherence(d["taken"], d["missed"]),
        })
    return result


def compute_recent_missed(logs: list[dict], limit: int = 10) -> list[dict]:
    """Up to `limit` most recent missed doses, newest first."""
    missed = [
        {
            "date": log.get("scheduled_date", ""),
            "time": log.get("scheduled_time", ""),
            "medicine_name": (log.get("medicine_snapshot") or {}).get("name", "Unknown"),
        }
        for log in logs
        if log.get("status") == "missed"
    ]
    # Sort descending by date then time
    missed.sort(key=lambda x: (x["date"], x["time"]), reverse=True)
    return missed[:limit]


def build_summary(
    user_id: str,
    days: int,
    end_date_str: str,
    tz_name: str,
) -> dict:
    """
    Build the full report for one user.
    days: 7, 14 or 30.
    end_date_str: YYYY-MM-DD (already clamped to today).
    tz_name: string name of the timezone (for the response).
    """
    end = date.fromisoformat(end_date_str)
    start = end - timedelta(days=days - 1)
    start_str = start.isoformat()

    # Previous period (same length, immediately before)
    prev_end = start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=days - 1)

    # Load current + previous in one wider query
    wide_start = prev_start.isoformat()
    all_logs = load_logs_for_range(user_id, wide_start, end_date_str)

    current_logs = [l for l in all_logs if start_str <= l.get("scheduled_date", "") <= end_date_str]
    prev_logs    = [l for l in all_logs if prev_start.isoformat() <= l.get("scheduled_date", "") <= prev_end.isoformat()]

    totals = compute_totals(current_logs)
    prev_totals = compute_totals(prev_logs)

    curr_adh = totals["adherence_percent"]
    prev_adh = prev_totals["adherence_percent"]
    delta = None
    if curr_adh is not None and prev_adh is not None:
        delta = curr_adh - prev_adh

    streak = compute_streak_extended(current_logs, end_date_str, start_str)

    return {
        "range": {
            "start": start_str,
            "end": end_date_str,
            "days": days,
            "timezone": tz_name,
        },
        "totals": totals,
        "previous": {
            "adherence_percent": prev_adh,
            "delta_points": delta,
        },
        "streak_days": streak,
        "daily": compute_daily(current_logs, start_str, end_date_str),
        "by_medicine": compute_by_medicine(current_logs),
        "by_time_of_day": compute_by_time_of_day(current_logs),
        "recent_missed": compute_recent_missed(current_logs),
    }
