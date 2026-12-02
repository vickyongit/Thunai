"""
THUNAI smoke test for Step 12A (security hardening + privacy).
Run with the backend server already running:
    python tests/smoke_security.py

Creates throwaway users (smoke-sec-xxxx@example.com) and deletes them at the end.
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
            headers = dict(r.headers)
    except urllib.error.HTTPError as e:
        text = e.read()
        status = e.code
        headers = dict(e.headers)
    except Exception as e:
        print(f"\nCannot reach {BASE}: {e}\nIs the backend running?")
        sys.exit(2)
    try:
        return status, json.loads(text or b"{}"), headers
    except ValueError:
        return status, {"raw": text.decode(errors="replace")[:200]}, headers


def check(label, got, expected):
    ok = got == expected
    results.append(ok)
    print(("PASS  " if ok else "FAIL  ") + f"{label}  (got {got!r}, expected {expected!r})")
    return ok


print("== Security headers ==")
s_h, b_h, h_h = call("GET", "/api/health")
check("GET /api/health returns 200", s_h, 200)
lower_h = {k.lower(): v for k, v in h_h.items()}
check("X-Content-Type-Options=nosniff", lower_h.get("x-content-type-options"), "nosniff")
check("X-Frame-Options=DENY", lower_h.get("x-frame-options"), "DENY")
check("Cache-Control=no-store", lower_h.get("cache-control"), "no-store")

print("\n== Signup terms requirement ==")
email = f"smoke-sec-{uuid.uuid4().hex[:8]}@example.com"
pw1 = "Smoke1234pass"
pw2 = "Smoke5678pass"

s_no_terms, _, _ = call("POST", "/api/auth/signup", {"name": "Smoke Sec", "email": email, "password": pw1})
check("signup without terms_accepted -> 400", s_no_terms, 400)

s_ok, b_ok, _ = call("POST", "/api/auth/signup", {
    "name": "Smoke Sec", "email": email, "password": pw1, "terms_accepted": True
})
check("signup with terms_accepted -> 201", s_ok, 201)
t0 = b_ok.get("data", {}).get("token")

print("\n== Change password & token versioning ==")
s_cp, b_cp, _ = call("POST", "/api/auth/change-password", {
    "current_password": pw1, "new_password": pw2
}, token=t0)
check("change-password -> 200", s_cp, 200)
t1 = b_cp.get("data", {}).get("token")
check("old token after change-password -> 401", call("GET", "/api/auth/me", token=t0)[0], 401)
check("new token after change-password -> 200", call("GET", "/api/auth/me", token=t1)[0], 200)

print("\n== Logout all ==")
s_la, b_la, _ = call("POST", "/api/auth/logout-all", token=t1)
check("logout-all -> 200", s_la, 200)
t2 = b_la.get("data", {}).get("token")
check("old token after logout-all -> 401", call("GET", "/api/auth/me", token=t1)[0], 401)
check("new token after logout-all -> 200", call("GET", "/api/auth/me", token=t2)[0], 200)

print("\n== Export data ==")
s_exp, b_exp, h_exp = call("GET", "/api/account/export", token=t2)
check("GET /api/account/export -> 200", s_exp, 200)
lower_exp_h = {k.lower(): v for k, v in h_exp.items()}
check("export has Content-Disposition attachment", "attachment" in lower_exp_h.get("content-disposition", ""), True)
exp_data = b_exp.get("data", {})
for k in ("profile", "medicines", "contacts", "dose_logs", "alert_logs", "coach_tips"):
    check(f"export has '{k}'", k in exp_data, True)
check("export profile hides password_hash", "password_hash" not in exp_data.get("profile", {}), True)

print("\n== Login rate limit on throwaway email ==")
lock_email = f"smoke-lock-{uuid.uuid4().hex[:8]}@example.com"
for _ in range(5):
    call("POST", "/api/auth/login", {"email": lock_email, "password": "WrongPassword1"})
s_429, b_429, h_429 = call("POST", "/api/auth/login", {"email": lock_email, "password": "WrongPassword1"})
check("6th login attempt for same email -> 429", s_429, 429)
check("429 includes Retry-After header", "retry-after" in {k.lower(): v for k, v in h_429.items()}, True)

print("\n== Delete account round-trip ==")
s_del_bad, _, _ = call("DELETE", "/api/account", {"password": "WrongPassword1"}, token=t2)
check("delete account with wrong password -> 401", s_del_bad, 401)
s_del_ok, _, _ = call("DELETE", "/api/account", {"password": pw2}, token=t2)
check("delete account with right password -> 200", s_del_ok, 200)
check("token after delete account -> 401", call("GET", "/api/auth/me", token=t2)[0], 401)

print()
passed, total = sum(results), len(results)
print(f"{passed}/{total} checks passed")
print("ALL GOOD" if passed == total else "SOMETHING FAILED — paste the FAIL lines above")
sys.exit(0 if passed == total else 1)
