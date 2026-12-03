# THUNAI Production Deployment Guide (Render + MongoDB Atlas)

This checklist walks you step by step from zero to a live, monitored THUNAI deployment on **MongoDB Atlas** and **Render**. Work through the checkboxes in order.

---

## A. MongoDB Atlas Setup (Database)

- [ ] **1. Create or open your Atlas cluster in Singapore**
  - In MongoDB Atlas, create a cluster in **AWS Singapore (`ap-southeast-1`)** so it sits in the **same region as your Render `thunai-api` service (`singapore`)**.
  - **Why region matters:** Every API request reads or writes MongoDB. Hosting the API and database in different continents adds 100–250 ms per query; keeping both in Singapore keeps database latency to single-digit milliseconds.

- [ ] **2. Create a dedicated least-privilege production user**
  - Go to **Database Access** → **Add New Database User**.
  - Do **not** reuse your local development user and do **not** pick `Atlas admin`.
  - Username: e.g. `thunai_prod_app`
  - Password: click **Autogenerate Secure Password** (save it in a password manager).
  - Under **Database User Privileges → Specific Privileges**, grant **`readWrite`** on database **`thunai_prod`** ONLY.

- [ ] **3. Build your `MONGO_URI` and URL-encode special characters**
  - Click **Cluster → Connect → Drivers** and copy the SRV connection string:
    ```text
    mongodb+srv://<username>:<password>@<cluster>.mongodb.net/thunai_prod?retryWrites=true&w=majority
    ```
  - Make sure `/thunai_prod` is right before `?retryWrites=true`.
  - **Important:** If your password contains `@`, `:`, `/`, `?`, `#`, `%`, `+`, `&`, or `=`, URL-encode it first! You can run this locally in PowerShell (never paste your password into git):
    ```powershell
    python -c "from urllib.parse import quote_plus; print(quote_plus(input('Password: ')))"
    ```

- [ ] **4. Configure Network Access (IP Allowlist)**
  - Go to **Network Access → Add IP Address**. Choose one approach:
    - **Option 1 (Simpler): Allow Access From Anywhere (`0.0.0.0/0`)**
      - Relies on TLS encryption + your strong random password + scoped `readWrite` user on `thunai_prod`. Never breaks if outbound IPs rotate.
    - **Option 2 (Stricter): Render Outbound IPs only**
      - Add Render's published static outbound IPv4 CIDR ranges for the Singapore region (`docs.render.com/static-outbound-ip-addresses`, or your `thunai-api` service's **Connect / Networking** panel in the Render Dashboard).
      - Tighter firewall, though you must update Atlas if Render changes outbound IPs or if you move plans/regions.

- [ ] **5. Plan Database Backups**
  - **Warning:** Atlas Free **M0** clusters do **NOT** include automated scheduled cloud backups or point-in-time recovery.
  - Before onboarding real users, either upgrade to a paid Atlas tier with automated backups **or** run scheduled `mongodump` backups onto encrypted storage:
    ```bash
    # Backup thunai_prod to a dated folder
    mongodump --uri="mongodb+srv://<username>:<password>@<cluster>.mongodb.net/thunai_prod" --out=./backups/thunai_$(date +%F)

    # Restore from backup into a target cluster
    mongorestore --uri="mongodb+srv://<username>:<password>@<cluster>.mongodb.net/thunai_prod" ./backups/thunai_YYYY-MM-DD/thunai_prod
    ```

---

## B. Render Setup (Initial Blueprint Deploy)

- [ ] **1. Connect GitHub**
  - Sign in at [dashboard.render.com](https://dashboard.render.com), connect your GitHub account, and authorize access to your THUNAI repository.

- [ ] **2. Create the Blueprint Instance**
  - Click **New + → Blueprint** ("New Blueprint Instance").
  - Select your repository and branch (`render.yaml` at the repo root defines both `thunai-api` and `thunai-web`).
  - Confirm that `thunai-api` uses an **always-on paid plan** (verify Render's current plan names/prices; do **not** downgrade `thunai-api` to Free, because Free services sleep and stop missed-dose detection and family alerts).

- [ ] **3. Fill in the prompted `sync: false` environment variables**

  | Service | Variable | Example / Format |
  | --- | --- | --- |
  | `thunai-api` | `MONGO_URI` | `mongodb+srv://thunai_prod_app:<encoded_pw>@cluster0.xxxxx.mongodb.net/thunai_prod?retryWrites=true&w=majority` |
  | `thunai-api` | `CLIENT_URLS` | Temporary `https://thunai-web.onrender.com` (updated in Step C once assigned) |
  | `thunai-api` | `GEMINI_API_KEY` | Optional AI Studio key (leave empty to use the built-in safe rule-based coach fallback) |
  | `thunai-api` | `TWILIO_ACCOUNT_SID` | Optional while `ALERT_PROVIDER=log`; Twilio SID (`AC...`) |
  | `thunai-api` | `TWILIO_AUTH_TOKEN` | Optional while `ALERT_PROVIDER=log`; Twilio Auth Token |
  | `thunai-api` | `TWILIO_FROM_NUMBER` | Optional while `ALERT_PROVIDER=log`; E.164 e.g. `+14155550123` |
  | `thunai-api` | `ALERT_CHANNELS` | `sms` (or `sms,voice`) |
  | `thunai-web` | `VITE_API_URL` | Temporary `https://thunai-api.onrender.com` (no trailing slash; updated in Step C) |

- [ ] **4. Run First Deploy & Check Logs**
  - Click **Apply** to start building both services.
  - To read build or runtime logs: click either service (`thunai-api` or `thunai-web`) in Render → **Logs** tab (or **Events** to inspect individual deploys).

---

## C. Wire the Two Services Together

Once both services finish deploying and Render shows their real `.onrender.com` URLs (note them without trailing slashes):

- [ ] **1. Update `thunai-api` CORS allowlist**
  - Open `thunai-api → Environment`.
  - Set `CLIENT_URLS` to the **exact** `thunai-web` origin, `https://`, **no trailing slash** (e.g., `https://thunai-web-xxxx.onrender.com`). Save & redeploy `thunai-api`.

- [ ] **2. Update `thunai-web` API URL**
  - Open `thunai-web → Environment`.
  - Set `VITE_API_URL` to the **exact** `thunai-api` URL, `https://`, **no trailing slash** (e.g., `https://thunai-api-xxxx.onrender.com`).

- [ ] **3. Fix Content-Security-Policy (`connect-src`) in `render.yaml`**
  - Open `render.yaml` in your repo, find the `Content-Security-Policy` header under `thunai-web`, and replace `https://thunai-api.onrender.com` in `connect-src` with your real `thunai-api` origin.
  - Commit and push that edit, then trigger **Manual Deploy → Clear build cache & deploy** on `thunai-web` so Vite embeds the final `VITE_API_URL` and Render applies the updated CSP header.

---

## D. Post-Deploy Verification Checklist

- [ ] **1. Liveness endpoint:** Visit `https://<your-api-url>/api/healthz` → returns HTTP 200 and `{"status":"alive"}`.
- [ ] **2. Deep health endpoint:** Visit `https://<your-api-url>/api/health` → returns HTTP 200 with:
  - `"status": "ok"`
  - `"database": "connected"`
  - `"scheduler": { "enabled": true, "running": true, "stale": false, ... }`
- [ ] **3. Single scheduler check:** In Render → `thunai-api → Logs`, verify there is **exactly ONE** `"Scheduler started ..."` line per startup (never two).
- [ ] **4. End-to-end user & missed-dose test:**
  - Open `https://<your-web-url>` and sign up with a throwaway test account.
  - Log in and add a medicine scheduled **3 minutes from now**.
  - After scheduled time + `MISSED_AFTER_MINUTES` (default 5 min), confirm the dose transitions to `missed` on the Dashboard and an alert log entry appears under **Alerts** (`provider: "log"`).
- [ ] **5. SPA routing refresh:** Navigate to `/dashboard` and perform a browser hard refresh (`Ctrl+Shift+R`). It must load the app cleanly (not a 404).
- [ ] **6. Browser DevTools console:** Press `F12 → Console` and verify **zero** CORS errors and **zero** Content-Security-Policy (`CSP`) violations.
- [ ] **7. Legal pages:** Open `/privacy` and `/terms` and confirm both render cleanly.
- [ ] **8. Clean up test user:** Open **Settings → Delete Account** and delete your throwaway test account.

---

## E. Uptime & Scheduler Monitoring

- [ ] **1. Create a free UptimeRobot (or Better Stack) monitor**
  - Monitor Type: **HTTP(s) — Keyword**
  - URL: `https://<your-api-url>/api/health`
  - Monitoring Interval: **5 minutes**
  - Keyword Check: alert when the response does **NOT** contain:
    ```text
    "status":"ok"
    ```
  - Alert Contact: your email address.
- [ ] **2. Why this catches both crashes AND a stalled scheduler**
  - Because `/api/health` always returns HTTP 200 while the web process is alive, Render will not enter a restart loop on transient database issues — instead, `/api/health` switches `"status"` to `"degraded"` whenever either MongoDB is disconnected **or** the scheduler has missed ticks for longer than `3 × SCHEDULER_INTERVAL_SECONDS` (after startup grace). Your keyword monitor detects that `"status":"ok"` disappeared and emails you immediately.

---

## F. Going Live With Real Alerts (Twilio)

- [ ] **1. Reminder on Twilio Trial Accounts**
  - Twilio **trial accounts** can **only** send SMS or voice calls to phone numbers explicitly **verified** inside your Twilio Console under *Verified Caller IDs*. Unverified numbers fail until you verify them or upgrade your Twilio account.
- [ ] **2. Safe rollout steps**
  1. Keep `ALERT_PROVIDER=log` during initial testing.
  2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (and `ALERT_CHANNELS=sms`) in `thunai-api → Environment`.
  3. Add **your own verified mobile number** as Priority 1 Trusted Contact on a test account.
  4. Change `ALERT_PROVIDER` from `log` to `twilio` and save/redeploy `thunai-api`.
  5. Trigger one test missed dose and confirm you receive the real SMS before adding family numbers.

---

## G. Rollback & Incident Runbook

- **Rollback to a previous working deploy:**
  - In Render, open the affected service (`thunai-api` or `thunai-web`) → **Deploys** tab → find the last known green deploy → click **Redeploy** (or `git revert` the bad commit and push).
- **Rotate a leaked secret:**
  1. Generate new value immediately (`openssl rand -hex 32` for `SECRET_KEY` / `JWT_SECRET_KEY`; rotate password in Atlas / key in Google AI Studio / token in Twilio Console).
  2. Update the variable in `thunai-api → Environment` and redeploy.
  3. Note: rotating `JWT_SECRET_KEY` invalidates all active login tokens and forces every user to sign in again safely.
- **If the scheduler stalls (`scheduler.stale: true` or missing ticks):**
  1. Check `https://<your-api-url>/api/health` for `scheduler.last_error` and `database` status.
  2. Check `thunai-api → Logs` for exceptions and confirm Atlas MongoDB is reachable.
  3. Verify `gunicorn.conf.py` still runs `workers = 1` with `preload_app = False`.
  4. In Render, run **Manual Deploy → Restart service**, then confirm `"Scheduler started"` appears once in logs and `/api/health` returns `"status":"ok"`.

---

## H. Cost Estimate & Complete Environment Variable Reference

> **Disclaimer:** Verify current pricing on Render, MongoDB Atlas, Google AI Studio, and Twilio before enabling paid resources.

| Component | Recommended Plan | Typical Cost | Notes |
| --- | --- | --- | --- |
| `thunai-web` (Frontend) | Render Static Site | Free (within bandwidth limits) | Global CDN + custom headers + SPA rewrite |
| `thunai-api` (Backend + Scheduler) | Render Web Service (`starter` always-on) | ~\$7/month | Paid plan prevents sleep so missed-dose scheduler runs 24/7 |
| MongoDB Atlas | M0 Free (dev/pilot) → M10+ (prod w/ backups) | \$0 (M0) / ~\$57+/mo (M10) | M0 lacks automated backups |
| Uptime Monitoring | UptimeRobot Free | \$0 | 5-minute keyword check on `/api/health` |
| Twilio SMS/Voice | Pay-as-you-go | Usage-based | Optional; `ALERT_PROVIDER=log` costs \$0 |
| Gemini API | AI Studio Free/Pay-as-you-go | \$0 / Usage-based | Optional; rule-based coach fallback costs \$0 |

### Environment Variables

| Variable | Service | Default / Example | Secret? | Description |
| --- | --- | --- | --- | --- |
| `APP_ENV` | `thunai-api` | `production` | No | Enforces required secrets and disables debug mode |
| `APP_VERSION` | `thunai-api` | `1.0.0` (fallback `dev`) | No | Reported on `/api/health` |
| `LOG_LEVEL` | `thunai-api` | `INFO` | No | `DEBUG`, `INFO`, `WARNING`, `ERROR`, or `CRITICAL` |
| `PORT` | `thunai-api` | Set by Render (`5000` fallback) | No | Port Gunicorn binds to |
| `TRUST_PROXY` | `thunai-api` | `true` | No | Enables `ProxyFix` for client IP / HTTPS behind Render |
| `SECRET_KEY` | `thunai-api` | Generated by Render | **Yes** | Flask signing secret (required in prod) |
| `JWT_SECRET_KEY` | `thunai-api` | Generated by Render | **Yes** | JWT signing key (required in prod) |
| `JWT_EXPIRES_HOURS` | `thunai-api` | `24` | No | Access token lifetime |
| `MONGO_URI` | `thunai-api` | `mongodb+srv://...` | **Yes** | Atlas connection string with DB password |
| `DB_NAME` | `thunai-api` | `thunai_prod` | No | MongoDB database name |
| `CLIENT_URLS` | `thunai-api` | `https://thunai-web...onrender.com` | No | Comma-separated allowed CORS origins |
| `APP_TIMEZONE` | `thunai-api` | `Asia/Kolkata` | No | Default clinic/user timezone |
| `SCHEDULER_ENABLED` | `thunai-api` | `true` | No | Enables background APScheduler tick |
| `SCHEDULER_INTERVAL_SECONDS` | `thunai-api` | `60` | No | Tick cadence in seconds |
| `MISSED_AFTER_MINUTES` | `thunai-api` | `5` | No | Grace period before a pending dose becomes `missed` |
| `ESCALATION_MAX_DELAY_MINUTES` | `thunai-api` | `30` | No | Max delay after missed deadline before escalation marks stale |
| `ALERT_PROVIDER` | `thunai-api` | `log` or `twilio` | No | Notification transport |
| `ALERT_CHANNELS` | `thunai-api` | `sms` or `sms,voice` | No | Enabled family alert channels |
| `ESCALATION_STEP_MINUTES` | `thunai-api` | `5` | No | Delay between contact priority escalation steps |
| `MAX_ALERT_ATTEMPTS` | `thunai-api` | `2` | No | Max attempts per escalation target |
| `MAX_ALERTS_PER_USER_PER_DAY` | `thunai-api` | `12` | No | Daily per-user alert cap |
| `DEFAULT_COUNTRY_CODE` | `thunai-api` | `+91` | No | Country code fallback for phone normalization |
| `ALERT_INCLUDE_MEDICINE_NAME` | `thunai-api` | `false` | No | Privacy toggle for alerts |
| `TWILIO_ACCOUNT_SID` | `thunai-api` | Empty (`AC...`) | **Yes** | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | `thunai-api` | Empty | **Yes** | Twilio Auth Token |
| `TWILIO_FROM_NUMBER` | `thunai-api` | Empty (`+1...`) | No | Twilio sender number |
| `GEMINI_API_KEY` | `thunai-api` | Empty | **Yes** | Google AI Studio key (optional; rule-based fallback if empty) |
| `GEMINI_MODEL` | `thunai-api` | `gemini-2.5-flash` | No | Gemini Flash model ID |
| `AI_TIMEOUT_SECONDS` | `thunai-api` | `10` | No | Upstream Gemini request timeout |
| `AI_MAX_REFRESHES_PER_DAY` | `thunai-api` | `3` | No | Daily manual coach refreshes per user |
| `MAX_CONTENT_LENGTH` | `thunai-api` | `102400` | No | Max HTTP body size (bytes) |
| `PYTHON_VERSION` | `thunai-api` | `3.13.2` | No | Render Python runtime version |
| `VITE_API_URL` | `thunai-web` | `https://thunai-api...onrender.com` | No | Build-time API base URL for Vite production bundle |
