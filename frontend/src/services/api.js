import { resolveApiConfig } from './config.js'

const { baseUrl: BASE_URL, error: API_CONFIG_ERROR } = resolveApiConfig()

export { BASE_URL, API_CONFIG_ERROR }

let _logoutCallback = null

/** Called once by AuthProvider so api.js can trigger logout on 401 */
export function registerLogoutCallback(cb) {
  _logoutCallback = cb
}

function getToken() {
  try {
    return localStorage.getItem('thunai_token')
  } catch {
    return null
  }
}

export function formatRetryAfter(seconds) {
  const sec = Number(seconds)
  if (!Number.isFinite(sec) || sec <= 0) return 'a moment'
  if (sec < 60) return `${Math.ceil(sec)} second${Math.ceil(sec) === 1 ? '' : 's'}`
  const mins = Math.ceil(sec / 60)
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`
  const hrs = Math.ceil(mins / 60)
  return `${hrs} hour${hrs === 1 ? '' : 's'}`
}

export function buildRateLimitMessage(json, headerVal) {
  const retrySec = json?.error?.retry_after_seconds ?? headerVal
  const base = json?.error?.message || 'Too many attempts.'
  if (retrySec) {
    return `${base} Please try again in ${formatRetryAfter(retrySec)}.`
  }
  return base
}

export async function request(path, options = {}) {
  if (API_CONFIG_ERROR) {
    throw new Error(API_CONFIG_ERROR)
  }
  const url = `${BASE_URL}${path}`
  const token = getToken()
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  }

  let res
  try {
    res = await fetch(url, { ...options, headers })
  } catch {
    throw new Error('Network error — please check your connection.')
  }

  // 401: token invalid/expired/revoked — trigger logout + redirect
  if (res.status === 401) {
    if (_logoutCallback) _logoutCallback()
    const json = await res.json().catch(() => ({}))
    throw new Error(json?.error?.message || 'Session expired. Please log in again.')
  }

  let json
  try {
    json = await res.json()
  } catch {
    throw new Error(`Server returned non-JSON response (status ${res.status}).`)
  }

  if (res.status === 429) {
    const msg = buildRateLimitMessage(json, res.headers.get('Retry-After'))
    const err = new Error(msg)
    err.status = 429
    throw err
  }

  if (!res.ok || !json.success) {
    const msg = json?.error?.message || `Request failed with status ${res.status}`
    throw new Error(msg)
  }

  return json
}

export async function getHealthStatus() {
  return request('/api/health')
}
