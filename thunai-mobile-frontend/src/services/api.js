import { Network } from '@capacitor/network'
import { resolveAppConfig } from './config.js'
import { getItem } from './storage.js'

export const TOKEN_KEY = 'thunai_token'
export const REQUEST_TIMEOUT_MS = 60000
export const WAKING_THRESHOLD_MS = 4000
export const RETRY_BACKOFF_MS = 800

let _config = resolveAppConfig()
let _unauthorizedHandler = null
let _serverStatusListeners = new Set()
let _activeWakingCount = 0
let _serverStatus = 'online'
let _networkOnline = true

export function getAppConfig() {
  return _config
}

/** Test helper to override resolved config cleanly in Vitest */
export function setAppConfigForTest(nextConfig) {
  _config = nextConfig
}

export function registerUnauthorizedHandler(cb) {
  _unauthorizedHandler = cb
  return () => {
    if (_unauthorizedHandler === cb) {
      _unauthorizedHandler = null
    }
  }
}

export function subscribeServerStatus(listener) {
  _serverStatusListeners.add(listener)
  listener(_serverStatus)
  return () => {
    _serverStatusListeners.delete(listener)
  }
}

function setServerStatus(next) {
  if (_serverStatus === next) return
  _serverStatus = next
  _serverStatusListeners.forEach((fn) => {
    try {
      fn(next)
    } catch {
      // ignore subscriber error
    }
  })
}

export function setNetworkOnlineForTest(online) {
  _networkOnline = Boolean(online)
}

export async function checkIsOnline() {
  try {
    const status = await Network.getStatus()
    if (status && typeof status.connected === 'boolean') {
      _networkOnline = status.connected
      return status.connected
    }
  } catch {
    // Fallback to navigator.onLine in browsers/tests
  }
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    _networkOnline = navigator.onLine
    return navigator.onLine
  }
  return _networkOnline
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

function isRetryableStatus(status) {
  return status === 502 || status === 503 || status === 504
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Normalized HTTP client for the THUNAI backend.
 * Always resolves (never throws) with `{ ok, data, error, status }`.
 */
export async function apiRequest(path, options = {}) {
  if (_config.error || !_config.apiUrl) {
    return {
      ok: false,
      data: null,
      error: {
        code: 'CONFIG_ERROR',
        message: _config.error || 'Missing VITE_API_URL configuration.',
      },
      status: 0,
    }
  }

  const online = await checkIsOnline()
  if (!online) {
    return {
      ok: false,
      data: null,
      error: {
        code: 'OFFLINE',
        message: 'You are offline. Check your internet connection and try again.',
      },
      status: 0,
    }
  }

  const {
    method = 'GET',
    body,
    headers: customHeaders = {},
    protectedCall = true,
    token: explicitToken,
    timeoutMs = REQUEST_TIMEOUT_MS,
    wakingThresholdMs = WAKING_THRESHOLD_MS,
    retryDelayMs = RETRY_BACKOFF_MS,
  } = options

  const token = explicitToken !== undefined ? explicitToken : await getItem(TOKEN_KEY)
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...customHeaders,
  }

  const url = `${_config.apiUrl}${path}`
  let markedWaking = false
  const wakingTimer = setTimeout(() => {
    markedWaking = true
    _activeWakingCount += 1
    setServerStatus('waking')
  }, wakingThresholdMs)

  const clearWaking = () => {
    clearTimeout(wakingTimer)
    if (markedWaking) {
      markedWaking = false
      _activeWakingCount = Math.max(0, _activeWakingCount - 1)
      if (_activeWakingCount === 0) {
        setServerStatus('online')
      }
    } else if (_activeWakingCount === 0) {
      setServerStatus('online')
    }
  }

  const maxAttempts = 2
  let lastStatus = 0

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController()
      const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs)

      try {
        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
          signal: controller.signal,
        })
        clearTimeout(timeoutHandle)
        lastStatus = res.status

        if (isRetryableStatus(res.status) && attempt < maxAttempts) {
          await sleep(retryDelayMs)
          continue
        }

        if (res.status === 401 && protectedCall && token && _unauthorizedHandler) {
          try {
            await _unauthorizedHandler()
          } catch {
            // ignore handler error
          }
        }

        const json = await res.json().catch(() => null)

        if (res.status === 429) {
          const msg = buildRateLimitMessage(json, res.headers?.get?.('Retry-After'))
          clearWaking()
          return {
            ok: false,
            data: null,
            error: {
              code: json?.error?.code || 'TOO_MANY_REQUESTS',
              message: msg,
              retryAfterSeconds: json?.error?.retry_after_seconds ?? null,
            },
            status: 429,
          }
        }

        if (isRetryableStatus(res.status)) {
          clearWaking()
          return {
            ok: false,
            data: null,
            error: {
              code: 'SERVER_UNAVAILABLE',
              message: 'The server is still starting up or busy. Please tap Retry in a moment.',
            },
            status: res.status,
          }
        }

        if (!res.ok || (json && json.success === false)) {
          clearWaking()
          return {
            ok: false,
            data: null,
            error: {
              code: json?.error?.code || 'REQUEST_FAILED',
              message: json?.error?.message || `Request failed (status ${res.status}).`,
              details: Array.isArray(json?.error?.details) ? json.error.details : [],
            },
            status: res.status,
          }
        }

        clearWaking()
        return {
          ok: true,
          data: json && 'data' in json ? json.data : json,
          message: json?.message || '',
          error: null,
          status: res.status,
        }
      } catch (err) {
        clearTimeout(timeoutHandle)
        const isAbort = err && err.name === 'AbortError'
        if (attempt < maxAttempts) {
          await sleep(retryDelayMs)
          continue
        }
        clearWaking()
        return {
          ok: false,
          data: null,
          error: {
            code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
            message: isAbort
              ? 'The server took too long to respond. Please check your connection and tap Retry.'
              : 'Could not reach the server. Please check your connection and tap Retry.',
          },
          status: lastStatus,
        }
      }
    }
  } finally {
    clearWaking()
  }

  return {
    ok: false,
    data: null,
    error: { code: 'UNKNOWN_ERROR', message: 'Unexpected request failure.' },
    status: lastStatus,
  }
}
