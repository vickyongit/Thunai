"""
THUNAI smoke test for Step 8 (reports API).
Run with the backend server already running:
    python tests/smoke_reports.py

Creates throwaway users (smoke-reports-xxxx@example.com) — safe to delete later.
"""
import json
import sys
import uuid
import datetime
import urllib.error
import urllib.request

BASE = "http://localhost:5000"
results = []


def call(method, path, body=None, token=None, raw_body=None):
    data = raw_body if raw_body is not None else (
        json.dumps(body).encode() if body is not None else None
    )
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read()
            status = r.status
    except urllib.error.HTTPError as e:
        text = e.read()
        status = e.code
    except Exception as e:
        print(f"\nCannot reach {BASE}: {e}\nIs the backend running?")
        sys.exit(2)
    try:
        return status, json.loads(text or b"{}")
    except ValueError:
        return status, {"raw": text.decode(errors="replace")[:200]}


def find(obj, key):
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        for v in obj.values():
            found = find(v, key)
            if found is not None:
                return found
    elif isinstance(obj, list):
        for v in obj:
            found = find(v, key)
            if found is not None:
                return found
    return None


def check(label, got, expected):
    ok = got == expected
    results.append(ok)
    print(("PASS  " if ok else "FAIL  ") + f"{label}  (got {got!r}, expected {expected!r})")
    return ok


def new_user(tag="reports"):
    email = f"smoke-{tag}-{uuid.uuid4().hex[:6]}@example.com"
    pw = "Smoke1234pass"
    s, b = call("POST", "/api/auth/signup", {"name": f"Smoke {tag}", "email": email, "password": pw, "terms_accepted": True})
    token = find(b, "token")
    if not token:
        s, b = call("POST", "/api/auth/login", {"email": email, "password": pw})
        token = find(b, "token")
    if not token:
        print(f"Could not sign up / log in test user ({s}): {b}")
        sys.exit(2)
    return token, email


VALID_MED = {
    "name": "SmokeReportMed", "dosage": "100 mg", "pills_per_dose": 1,
    "times": ["09:00", "21:00"], "repeat_type": "daily",
    "start_date": "2024-01-01",
}

print("== Setup ==")
A, emailA = new_user("a")
B, emailB = new_user("b")

print("\n== Default response shape ==")
s, b = call("GET", "/api/reports/summary", token=A)
check("GET /api/reports/summary returns 200", s, 200)
data = b.get("data", {})
for key in ["range", "totals", "previous", "streak_days", "daily", "by_medicine",
            "by_time_of_day", "recent_missed"]:
    check(f"response has '{key}'", key in data, True)

check("range.days defaults to 7", data.get("range", {}).get("days"), 7)
check("totals.adherence_percent is null for empty user", data.get("totals", {}).get("adherence_percent"), None)
check("totals.on_time_percent is null for empty user", data.get("totals", {}).get("on_time_percent"), None)
check("daily has exactly 7 entries", len(data.get("daily", [])), 7)
check("by_time_of_day has 4 buckets", len(data.get("by_time_of_day", [])), 4)

print("\n== Range toggle ==")
s, b = call("GET", "/api/reports/summary?days=14", token=A)
check("days=14 returns 200", s, 200)
check("days=14 gives 14 daily entries", len(b.get("data", {}).get("daily", [])), 14)

s, b = call("GET", "/api/reports/summary?days=30", token=A)
check("days=30 returns 200", s, 200)
check("days=30 gives 30 daily entries", len(b.get("data", {}).get("daily", [])), 30)

print("\n== Validation ==")
check("days=15 → 400", call("GET", "/api/reports/summary?days=15", token=A)[0], 400)
check("days=abc → 400", call("GET", "/api/reports/summary?days=abc", token=A)[0], 400)
check("days=0 → 400", call("GET", "/api/reports/summary?days=0", token=A)[0], 400)
check("bad end format → 400", call("GET", "/api/reports/summary?end=not-a-date", token=A)[0], 400)

# Future end should be clamped (not 400)
s, b = call("GET", "/api/reports/summary?end=2099-01-01", token=A)
check("future end clamped → 200", s, 200)
today_str = datetime.date.today().isoformat()
end_returned = b.get("data", {}).get("range", {}).get("end", "")
check("future end clamped to today or before", end_returned <= today_str, True)

print("\n== Auth ==")
check("no token → 401", call("GET", "/api/reports/summary")[0], 401)

print("\n== User isolation ==")
# User B should see empty report (their own empty data, not A's)
s, b = call("GET", "/api/reports/summary?days=30", token=B)
check("B gets 200", s, 200)
check("B scheduled = 0 (no data)", b.get("data", {}).get("totals", {}).get("scheduled"), 0)

print("\n== Time-of-day bucket order ==")
bucket_names = [bkt["bucket"] for bkt in data.get("by_time_of_day", [])]
check("buckets in fixed order", bucket_names, ["morning", "afternoon", "evening", "night"])

print("\n== Previous period ==")
prev = data.get("previous", {})
check("previous has adherence_percent key", "adherence_percent" in prev, True)
check("previous has delta_points key", "delta_points" in prev, True)

print()
passed, total = sum(results), len(results)
print(f"{passed}/{total} checks passed")
print("ALL GOOD" if passed == total else "SOMETHING FAILED — paste the FAIL lines above")
sys.exit(0 if passed == total else 1)
