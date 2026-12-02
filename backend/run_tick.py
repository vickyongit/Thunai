"""
run_tick.py — manually run one scheduler tick.

Usage (from backend/ folder):
    python run_tick.py

Builds the Flask app WITHOUT starting the background scheduler,
runs run_tick() once, and prints the result.
"""
import sys
import os

# Allow running from the backend/ directory
sys.path.insert(0, os.path.dirname(__file__))

# Disable the scheduler so it doesn't start in the background
os.environ.setdefault("SCHEDULER_ENABLED", "false")

from app import create_app
from app.schedulers.reminder_scheduler import run_tick

app = create_app()

with app.app_context():
    print("Running one scheduler tick...")
    result = run_tick()
    esc = result.get("escalations", {})
    print(f"\nResult: {result}")
    print(f"  logs_created  : {result['logs_created']}")
    print(f"  marked_missed : {result['marked_missed']}")
    print(f"  stale         : {result['stale']}")
    print("Escalations:")
    print(f"  processed     : {esc.get('processed', 0)}")
    print(f"  alerts_sent   : {esc.get('alerts_sent', 0)}")
    print(f"  failed        : {esc.get('failed', 0)}")
    print(f"  skipped       : {esc.get('skipped', 0)}")
    print(f"  cancelled     : {esc.get('cancelled', 0)}")
    print(f"  no_contacts   : {esc.get('no_contacts', 0)}")
