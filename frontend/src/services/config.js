/**
 * Resolve and validate the backend API base URL for Vite environments.
 *
 * - In development (`PROD === false`), returns an empty string so Vite's dev
 *   proxy handles `/api` requests cleanly.
 * - In production (`PROD === true`), requires `VITE_API_URL` (absolute https URL,
 *   no trailing slash). If missing or invalid, returns `{ baseUrl: '', error }`
 *   so the UI can display a clear configuration error screen instead of calling
 *   the static site's own host.
 */
export function resolveApiConfig(env = import.meta.env || {}) {
  const isProd = Boolean(env.PROD)
  if (!isProd) {
    return { baseUrl: '', error: null }
  }

  const raw = String(env.VITE_API_URL || '').trim()
  if (!raw) {
    return {
      baseUrl: '',
      error:
        'Missing VITE_API_URL configuration. Set VITE_API_URL to your Thunai API HTTPS URL (for example, https://thunai-api.onrender.com) and redeploy.',
    }
  }

  const cleaned = raw.replace(/\/+$/, '')
  let parsed
  try {
    parsed = new URL(cleaned)
  } catch {
    return {
      baseUrl: '',
      error: `Invalid VITE_API_URL (${raw}). Expected an absolute https:// URL with no trailing slash.`,
    }
  }

  const isLocalHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  if (parsed.protocol !== 'https:' && !(isLocalHost && parsed.protocol === 'http:')) {
    return {
      baseUrl: '',
      error: `VITE_API_URL must use https:// in production (received ${raw}).`,
    }
  }

  return { baseUrl: cleaned, error: null }
}
