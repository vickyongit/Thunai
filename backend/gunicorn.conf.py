"""
Gunicorn configuration for THUNAI backend (Render Python web service).

Usage:
    gunicorn -c gunicorn.conf.py wsgi:app
"""
import os


def parse_port(raw_port: str | None, default: int = 5000) -> int:
    """Safely parse PORT from environment, falling back to default if invalid."""
    if raw_port is None:
        return default
    raw_str = str(raw_port).strip()
    if not raw_str:
        return default
    try:
        port = int(raw_str)
        if 1 <= port <= 65535:
            return port
    except (TypeError, ValueError):
        pass
    return default


bind = f"0.0.0.0:{parse_port(os.environ.get('PORT'), default=5000)}"

# INTENTIONAL: run exactly 1 worker process so only ONE in-process APScheduler
# instance runs (multiple workers would start duplicate schedulers).
# Concurrency is provided by threads=4; note that run_tick() and DB unique
# indexes also make missed-dose and alert creation idempotent.
# NEVER pass --preload (preload_app=False): a scheduler thread started in the
# master process before forking would not survive in the forked worker.
workers = 1
threads = 4
preload_app = False

timeout = 60
graceful_timeout = 30

# Log access and error output to stdout so Render captures everything centrally.
accesslog = "-"
errorlog = "-"

# Use in-memory tmp directory on Linux/Render when available to avoid slow disk heartbeats.
if os.path.isdir("/dev/shm"):
    worker_tmp_dir = "/dev/shm"
