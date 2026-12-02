# THUNAI Pre-Launch Security Checklist

Complete every item below before deploying THUNAI to production.

## 1. Rotate Secrets & Audit Git History
- [ ] Run `python tools/scan_secrets.py` from `backend/` and confirm exit code `0`.
- [ ] **Rotate any secret that ever existed in git or `.env.example`**:
  - Replace the MongoDB Atlas database user password (`MONGO_URI`) that appeared in earlier `.env.example` commits.
  - Generate fresh, high-entropy random values (`python -c "import secrets; print(secrets.token_hex(32))"`) for `SECRET_KEY` and `JWT_SECRET_KEY`.
- [ ] Confirm `backend/.env` and `frontend/.env` are never tracked (`git status --ignored`).

## 2. Production Environment Configuration
- [ ] Set `APP_ENV=production` and `FLASK_DEBUG=false`.
- [ ] Set `CLIENT_URLS` to exact HTTPS production frontend origin(s) (no wildcards, no `localhost`).
- [ ] Set `TRUST_PROXY=true` if deploying behind Render/Railway/Nginx/Cloudflare so `ProxyFix` reads real client IPs and HTTPS scheme.
- [ ] Verify startup fails fast if `SECRET_KEY`, `JWT_SECRET_KEY`, `MONGO_URI`, or `CLIENT_URLS` is missing.

## 3. Database & Network Hardening (MongoDB Atlas)
- [ ] Restrict MongoDB Atlas IP Access List to your backend host's egress IPs (do not leave `0.0.0.0/0` open unless required and paired with strong credentials).
- [ ] Use a dedicated least-privilege Atlas database user (readWrite on the `thunai` database only, not Atlas admin).
- [ ] Enable automated backups / point-in-time recovery on MongoDB Atlas.

## 4. Third-Party Providers (Twilio & Gemini)
- [ ] Keep `ALERT_INCLUDE_MEDICINE_NAME=false` unless users explicitly opt in after legal review.
- [ ] Set daily/monthly spend limits and geo-permissions in Twilio Console (allow only target country codes such as `+91`).
- [ ] Restrict the `GEMINI_API_KEY` in Google AI Studio / Google Cloud Console (Generative Language API only, quota limits set).

## 5. Legal & Privacy Review
- [ ] Have a qualified lawyer review `/privacy` and `/terms` and remove the `"DRAFT: have a lawyer review before launch"` banner once finalized.
- [ ] Replace `privacy@thunai.example` with a real monitored support/privacy mailbox.

## 6. Verification
- [ ] Run `.\venv\Scripts\python.exe -m pytest tests/ -v` and confirm all tests pass.
- [ ] Verify HTTPS redirects, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `Cache-Control: no-store` on `/api/*`, and rate-limit `429` responses in staging.
