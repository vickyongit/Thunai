"""
THUNAI smoke test for Step 9 (AI Coach API).
Run with the backend server already running (works with GEMINI_API_KEY empty):
    python tests/smoke_coach.py

Creates throwaway users (smoke-coach-xxxx@example.com) — safe to delete later.
"""
import json
import sys
import uuid
import urllib.error
import urllib.request

BASE = "http://localhost:5000"
results = []


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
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


def new_user(tag="coach"):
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


print("== Setup ==")
A, emailA = new_user("coach-a")
B, emailB = new_user("coach-b")

print("\n== Auth ==")
check("GET /api/coach/today without token -> 401", call("GET", "/api/coach/today")[0], 401)
check("POST /api/coach/refresh without token -> 401", call("POST", "/api/coach/refresh")[0], 401)

print("\n== Response shape & caching ==")
s1, b1 = call("GET", "/api/coach/today", token=A)
check("GET /api/coach/today returns 200", s1, 200)
d1 = b1.get("data", {})
for key in ["date", "language", "source", "summary", "tips", "disclaimer", "can_refresh", "refreshes_left"]:
    check(f"response has '{key}'", key in d1, True)
check("tips has 3 or 4 items", 3 <= len(d1.get("tips", [])) <= 4, True)

s2, b2 = call("GET", "/api/coach/today", token=A)
check("second GET /api/coach/today returns 200", s2, 200)
d2 = b2.get("data", {})
check("second GET returns identical summary", d2.get("summary"), d1.get("summary"))
check("second GET returns identical tips", d2.get("tips"), d1.get("tips"))

print("\n== Refresh limit (3/day, 4th -> 429) ==")
for i in range(1, 4):
    sr, br = call("POST", "/api/coach/refresh", token=A)
    check(f"refresh #{i} returns 200", sr, 200)
sr4, _ = call("POST", "/api/coach/refresh", token=A)
check("refresh #4 returns 429", sr4, 429)

print("\n== User isolation ==")
sb, bb = call("GET", "/api/coach/today", token=B)
check("user B GET /api/coach/today returns 200", sb, 200)
check("user B still has can_refresh=True", bb.get("data", {}).get("can_refresh"), True)

print("\n== Health check AI metadata ==")
sh, bh = call("GET", "/api/health")
check("GET /api/health returns 200", sh, 200)
ai_health = bh.get("data", {}).get("ai", {})
check("health.ai has provider", "provider" in ai_health, True)
check("health.ai has configured", "configured" in ai_health, True)
check("health.ai has breaker_open", "breaker_open" in ai_health, True)

print()
passed, total = sum(results), len(results)
print(f"{passed}/{total} checks passed")
print("ALL GOOD" if passed == total else "SOMETHING FAILED — paste the FAIL lines above")
sys.exit(0 if passed == total else 1)
