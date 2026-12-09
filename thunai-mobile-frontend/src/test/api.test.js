import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Network } from '@capacitor/network'
import { Preferences } from '@capacitor/preferences'
import {
  apiRequest,
  registerUnauthorizedHandler,
  setAppConfigForTest,
  subscribeServerStatus,
  TOKEN_KEY,
} from '../services/api.js'
import { resolveAppConfig } from '../services/config.js'

vi.mock('@capacitor/network', () => ({
  Network: {
    getStatus: vi.fn(async () => ({ connected: true, connectionType: 'wifi' })),
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
  },
}))

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async () => ({ value: null })),
    set: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  },
}))

describe('api.js', () => {
  beforeEach(() => {
    setAppConfigForTest(
      resolveAppConfig({
        VITE_API_URL: 'https://api.example.com/',
        VITE_WEB_URL: 'https://web.example.com',
      })
    )
    Network.getStatus.mockResolvedValue({ connected: true })
    Preferences.get.mockResolvedValue({ value: 'jwt-abc-123' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('attaches Bearer token and strips trailing slash from VITE_API_URL', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { ping: 'pong' }, message: 'OK' }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiRequest('/api/test')

    expect(res.ok).toBe(true)
    expect(res.data).toEqual({ ping: 'pong' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.com/api/test')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer jwt-abc-123')
  })

  it('triggers unauthorized handler when a protected call returns 401', async () => {
    const onUnauthorized = vi.fn()
    const unregister = registerUnauthorizedHandler(onUnauthorized)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid token' },
        }),
      }))
    )

    const res = await apiRequest('/api/auth/me', { protectedCall: true })

    expect(res.ok).toBe(false)
    expect(res.status).toBe(401)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    unregister()
  })

  it('retries once on 503 and returns a friendly error if still unavailable', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiRequest('/api/doses/today', { retryDelayMs: 1 })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(res.ok).toBe(false)
    expect(res.status).toBe(503)
    expect(res.error.code).toBe('SERVER_UNAVAILABLE')
    expect(res.error.message).toMatch(/starting up|retry/i)
  })

  it('publishes waking status for slow requests and clears back to online when done', async () => {
    const observedStatuses = []
    const unsub = subscribeServerStatus((s) => observedStatuses.push(s))

    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                json: async () => ({ success: true, data: { ok: true } }),
              })
            }, 30)
          })
      )
    )

    const res = await apiRequest('/api/health', { wakingThresholdMs: 5 })

    expect(res.ok).toBe(true)
    expect(observedStatuses).toContain('waking')
    expect(observedStatuses[observedStatuses.length - 1]).toBe('online')
    unsub()
  })

  it('formats 429 rate-limit messages using retry_after_seconds from the backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 429,
        headers: { get: () => null },
        json: async () => ({
          success: false,
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many login attempts.',
            retry_after_seconds: 180,
          },
        }),
      }))
    )

    const res = await apiRequest('/api/auth/login', { protectedCall: false, token: null })

    expect(res.ok).toBe(false)
    expect(res.status).toBe(429)
    expect(res.error.message).toContain('3 minutes')
  })

  it('fails fast without calling fetch when the device is offline', async () => {
    Network.getStatus.mockResolvedValue({ connected: false })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiRequest('/api/auth/me')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(res.ok).toBe(false)
    expect(res.error.code).toBe('OFFLINE')
    expect(res.error.message).toMatch(/offline/i)
  })

  it('reports missing VITE_API_URL cleanly without issuing network calls', async () => {
    setAppConfigForTest(resolveAppConfig({ VITE_API_URL: '' }))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiRequest('/api/health')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(res.ok).toBe(false)
    expect(res.error.code).toBe('CONFIG_ERROR')
    expect(res.error.message).toContain('VITE_API_URL')
    expect(TOKEN_KEY).toBe('thunai_token')
  })
})
