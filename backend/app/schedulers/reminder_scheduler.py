"""
Reminder scheduler for THUNAI.

Runs a background job every SCHEDULER_INTERVAL_SECONDS that:
  (a) Creates today's (and yesterday's) dose logs for ALL users.
  (b) Marks overdue pending doses as "missed" with appropriate escalation_status.
  (c) Processes missed-dose family alert escalations.
"""
import atexit
import os
import logging
import threading
from datetime import datetime, timezone, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.events import EVENT_JOB_ERROR

logger = logging.getLogger(__name__)

# Module-level status (readable by the health endpoint)
started_at: datetime | None = None
last_run_at: datetime | None = None
last_run_result: dict | None = None
last_error: str | None = None

_scheduler: BackgroundScheduler | None = None
_scheduler_lock = threading.Lock()
_atexit_registered = False


def run_tick(now: datetime | None = None) -> dict:
    """
    Execute one scheduler tick.

    Args:
        now: Optional UTC datetime override (useful for testing). Defaults to utcnow.

    Returns:
        dict with keys: logs_created, marked_missed, stale
    """
    global last_run_at, last_run_result, last_error

    if now is None:
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    result = {
        "logs_created": 0,
        "marked_missed": 0,
        "stale": 0,
        "escalations": {
            "processed": 0,
            "alerts_sent": 0,
            "failed": 0,
            "skipped": 0,
            "cancelled": 0,
            "no_contacts": 0,
        },
    }

    # ── Import inside function to avoid circular imports at module load time ──
    from flask import current_app
    from app.utils.timezone import get_app_timezone
    from app.services.dose_service import ensure_logs_for_all_users
    from app.models.dose_log import get_dose_logs_collection

    cfg = current_app.config
    missed_after = cfg.get("MISSED_AFTER_MINUTES", 5)
    escalation_max = cfg.get("ESCALATION_MAX_DELAY_MINUTES", 30)

    tz = get_app_timezone()

    # ── Part (a): Ensure today's (and yesterday's) logs exist for all users ──
    try:
        today_local = datetime.now(tz)
        today_str = today_local.strftime("%Y-%m-%d")
        yesterday_str = (today_local - timedelta(days=1)).strftime("%Y-%m-%d")

        created_today = ensure_logs_for_all_users(today_str, tz)
        created_yesterday = ensure_logs_for_all_users(yesterday_str, tz)
        result["logs_created"] = created_today + created_yesterday
    except Exception as e:
        logger.warning("Scheduler tick — error in log-creation phase: %s", e)

    # ── Part (b): Mark overdue pending doses as missed ────────────────────────
    try:
        col = get_dose_logs_collection()
        missed_cutoff = now - timedelta(minutes=missed_after)
        escalation_cutoff = now - timedelta(minutes=missed_after + escalation_max)

        # Find all pending doses whose scheduled_at is before the missed cutoff.
        # Iterate via cursor; never pull all into memory.
        cursor = col.find(
            {
                "status": "pending",
                "scheduled_at": {"$lte": missed_cutoff},
            },
            {"_id": 1, "scheduled_at": 1},
            batch_size=100,
        )

        for doc in cursor:
            scheduled_at = doc["scheduled_at"]
            if scheduled_at.tzinfo is None:
                scheduled_at = scheduled_at.replace(tzinfo=timezone.utc)

            # Determine escalation_status:
            # missed deadline = scheduled_at + missed_after_minutes
            missed_deadline = scheduled_at + timedelta(minutes=missed_after)
            if now - missed_deadline <= timedelta(minutes=escalation_max):
                esc_status = "pending"
            else:
                esc_status = "stale"

            # Atomic update: only change status if still "pending"
            updated = col.find_one_and_update(
                {"_id": doc["_id"], "status": "pending"},
                {
                    "$set": {
                        "status": "missed",
                        "missed_at": now,
                        "escalation_status": esc_status,
                        "updated_at": now,
                    }
                },
                return_document=True,
            )
            if updated is not None:
                result["marked_missed"] += 1
                if esc_status == "stale":
                    result["stale"] += 1

    except Exception as e:
        logger.warning("Scheduler tick — error in missed-detection phase: %s", e)

    # ── Part (c): Process missed-dose escalations (own try/except) ────────────
    try:
        from app.services.escalation_service import process_escalations
        result["escalations"] = process_escalations(now=now)
    except Exception as e:
        logger.warning("Scheduler tick — error in escalation phase: %s", e)

    last_run_at = now
    last_run_result = result
    last_error = None
    logger.info("Scheduler tick done: %s", result)
    return result


def _job_listener(event):
    """Log scheduler job errors without crashing."""
    global last_error
    if event.exception:
        last_error = str(event.exception)
        logger.error("Scheduler job raised an exception: %s", event.exception)


def _tick_job():
    """Wrapper called by APScheduler; always runs inside the Flask app context."""
    global last_error
    try:
        run_tick()
    except Exception as e:
        last_error = str(e)
        logger.exception("Unexpected error in scheduler tick: %s", e)


def shutdown_scheduler():
    """Gracefully stop the background scheduler if running."""
    global _scheduler
    with _scheduler_lock:
        if _scheduler is not None:
            try:
                if _scheduler.running:
                    _scheduler.shutdown(wait=False)
                    logger.info("Scheduler stopped cleanly.")
            except Exception as exc:
                logger.warning("Error during scheduler shutdown: %s", exc)
            finally:
                _scheduler = None


def start_scheduler(app):
    """
    Start the APScheduler background scheduler.

    Guards:
    - Only starts when SCHEDULER_ENABLED is True.
    - Skips if we are the Werkzeug reloader *parent* process (WERKZEUG_RUN_MAIN != "true"
      when FLASK_DEBUG is on), so there is exactly one scheduler per process.
    - Under gunicorn (workers=1, preload_app=False) and waitress, DEBUG is False
      so this guard lets the worker process start the scheduler exactly once.
    - Thread-safe lock prevents duplicate starts even across concurrent imports.
    """
    global _scheduler, started_at, last_run_at, last_run_result, last_error, _atexit_registered

    if not app.config.get("SCHEDULER_ENABLED", True):
        logger.info("Scheduler is disabled (SCHEDULER_ENABLED=false).")
        return

    # Werkzeug auto-reload guard (only applies when Flask debug reloader is active)
    if (
        app.config.get("DEBUG", False)
        and not app.config.get("TESTING", False)
        and os.environ.get("WERKZEUG_RUN_MAIN") != "true"
    ):
        logger.debug("Skipping scheduler start in Werkzeug reloader parent process.")
        return

    with _scheduler_lock:
        if _scheduler is not None and _scheduler.running:
            logger.debug("Scheduler already running; skipping second start.")
            return

        interval = app.config.get("SCHEDULER_INTERVAL_SECONDS", 60)

        sched = BackgroundScheduler(
            daemon=True,
            job_defaults={
                "coalesce": True,
                "max_instances": 1,
                "misfire_grace_time": max(interval, 30),
            },
            timezone="UTC",
        )
        sched.add_listener(_job_listener, EVENT_JOB_ERROR)

        # Wrap the job so it runs inside the Flask app context
        def _job_with_ctx():
            with app.app_context():
                _tick_job()

        sched.add_job(
            _job_with_ctx,
            trigger="interval",
            seconds=interval,
            id="reminder_tick",
            replace_existing=True,
        )

        sched.start()
        _scheduler = sched
        started_at = datetime.now(timezone.utc)
        last_run_at = None
        last_run_result = None
        last_error = None

        logger.info(
            "Scheduler started (interval=%ss, missed_after=%smin, escalation_max=%smin).",
            interval,
            app.config.get("MISSED_AFTER_MINUTES", 5),
            app.config.get("ESCALATION_MAX_DELAY_MINUTES", 30),
        )

        if not _atexit_registered:
            atexit.register(shutdown_scheduler)
            _atexit_registered = True


def _utc_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_status(interval_seconds: int | None = None) -> dict:
    """Return the current scheduler status (including stale check) for /api/health."""
    from flask import current_app, has_app_context

    if has_app_context():
        enabled = bool(current_app.config.get("SCHEDULER_ENABLED", True))
        interval = int(
            interval_seconds
            if interval_seconds is not None
            else current_app.config.get("SCHEDULER_INTERVAL_SECONDS", 60)
        )
    else:
        enabled = _scheduler is not None
        interval = int(interval_seconds if interval_seconds is not None else 60)

    interval = max(1, interval)
    running = bool(enabled and _scheduler is not None and _scheduler.running)
    grace_seconds = 3 * interval
    now = datetime.now(timezone.utc)

    last_dt = _utc_aware(last_run_at)
    start_dt = _utc_aware(started_at)

    if not enabled:
        stale = False
    elif last_dt is not None:
        stale = (now - last_dt).total_seconds() > grace_seconds
    elif start_dt is not None:
        stale = (now - start_dt).total_seconds() > grace_seconds
    else:
        stale = not running

    return {
        "enabled": enabled,
        "running": running,
        "stale": stale,
        "started_at": start_dt.isoformat() if start_dt else None,
        "last_run_at": last_dt.isoformat() if last_dt else None,
        "last_error": last_error,
    }
