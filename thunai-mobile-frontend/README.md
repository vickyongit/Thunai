# THUNAI Mobile (Android — Capacitor)

The Android mobile companion app for **THUNAI**, an AI health companion that helps older adults take medicines on time and notifies trusted family members when a dose is missed.

---

## Prerequisites (Windows)

1. **Node.js LTS** (v20 or v22 recommended; verify with `node -v` and `npm -v`).
2. **Android Studio** (latest stable) with:
   - **Android SDK Platform** (API 34 or 35)
   - **Android SDK Build-Tools** and **Platform-Tools** (`adb`)
   - **JDK 17** (bundled with Android Studio)
3. **One Android target:**
   - **Real Android phone:** Enable **Developer options → USB debugging**, connect via USB, and tap **Allow USB debugging** on the phone.
   - **Or Emulator:** In Android Studio → **Device Manager → Create Virtual Device** (e.g., Pixel 7 with Google APIs).

---

## Setup Commands (PowerShell)

```powershell
cd thunai-mobile-frontend
Copy-Item .env.example .env
npm install
```

> **Important — App ID (`com.vickyongit.thunai`):**
> The Android Application ID lives in `APP_ID` at the top of `capacitor.config.js`. Change it **before** your first Google Play upload — once an app is published on Google Play, its App ID is **permanent** and cannot be changed for future updates.

---

## Environment Variables (`.env`)

| Variable | Description | Example |
| --- | --- | --- |
| `VITE_API_URL` | Live THUNAI Flask backend URL (HTTPS, no trailing slash) | `https://thunai-limm.onrender.com` |
| `VITE_WEB_URL` | Live THUNAI web app URL (used for Terms & Privacy links in system browser) | `https://thunai-web.onrender.com` |

Both values are embedded at build time by Vite. Never hardcode backend URLs or commit `.env` (it is ignored in `.gitignore`).

---

## Running in the Browser (Fast UI Development)

```powershell
cd thunai-mobile-frontend
npm run dev
```

Open the URL printed in the terminal (default `http://localhost:5174`).

---

## Building and Opening in Android Studio

Whenever you change React code, styles, or `.env`:

```powershell
cd thunai-mobile-frontend
npm run android:sync
npm run android:open
```

- `npm run android:sync` runs `npm run build` (`dist/`) and `npx cap sync android`.
- `npm run android:open` launches Android Studio with the `android/` project.

### Running on a Phone or Emulator

1. Wait for Android Studio's Gradle sync to finish (bottom status bar).
2. Select your connected Android phone or created Emulator in the top device dropdown.
3. Click the green **Run ▶** button (or press `Shift+F10`).

---

## CORS Requirement on the Backend (`https://localhost`)

Capacitor serves the Android WebView from origin **`https://localhost`** (`androidScheme: 'https'` in `capacitor.config.js`).

Your live backend's `CLIENT_URLS` environment variable on Render **must** include `https://localhost` alongside your web app URL (comma-separated, no trailing slash), for example:

```text
CLIENT_URLS=https://thunai-web.onrender.com,https://localhost
```

When developing locally in the browser (`npm run dev` on port `5174`), also ensure `http://localhost:5174` is allowed if testing directly from desktop browser against local/remote API.

Verify live CORS headers from Windows PowerShell:

```powershell
curl.exe -i -X OPTIONS https://thunai-limm.onrender.com/api/auth/login -H "Origin: https://localhost" -H "Access-Control-Request-Method: POST"
```

Confirm the response includes:

```text
Access-Control-Allow-Origin: https://localhost
```

---

## Security Note: Token Storage

Authentication tokens are currently stored via `src/services/storage.js` using `@capacitor/preferences` (unencrypted Android `SharedPreferences` / browser `localStorage`). Because every token access goes through `storage.js`, **move `storage.js` to Android Keystore / encrypted storage before a public Play Store release**.

---

## Known Limits (Step M1)

- **Free server cold start:** The live Render backend may sleep after inactivity; the first request can take 50+ seconds while waking up. The app shows a calm *"Waking up the server, this can take up to a minute..."* banner and retries once automatically.
- **Tokens not yet encrypted:** Stored via `@capacitor/preferences` until encrypted storage is added prior to public release.
- **Android only:** Only the Android Capacitor platform is configured; iOS is excluded.
- **Placeholder tabs:** Today, Medicines, Family, and Reports tabs are shells in Step M1; only Auth, App Shell, Elder Mode toggle, and More tab logout are active.
