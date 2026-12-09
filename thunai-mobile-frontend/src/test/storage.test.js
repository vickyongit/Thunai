import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Preferences } from '@capacitor/preferences'
import { getItem, removeItem, setItem } from '../services/storage.js'

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(),
    set: vi.fn(),
    remove: vi.fn(),
  },
}))

describe('storage.js', () => {
  const store = new Map()

  beforeEach(() => {
    store.clear()
    Preferences.get.mockImplementation(async ({ key }) => ({
      value: store.has(key) ? store.get(key) : null,
    }))
    Preferences.set.mockImplementation(async ({ key, value }) => {
      store.set(key, value)
    })
    Preferences.remove.mockImplementation(async ({ key }) => {
      store.delete(key)
    })
  })

  it('completes get, set, and remove round trips via Preferences', async () => {
    expect(await getItem('thunai_token')).toBeNull()

    await setItem('thunai_token', 'token-xyz')
    expect(await getItem('thunai_token')).toBe('token-xyz')

    await removeItem('thunai_token')
    expect(await getItem('thunai_token')).toBeNull()
  })

  it('falls back to localStorage when Capacitor Preferences throws', async () => {
    Preferences.get.mockRejectedValue(new Error('Preferences unavailable'))
    Preferences.set.mockRejectedValue(new Error('Preferences unavailable'))
    Preferences.remove.mockRejectedValue(new Error('Preferences unavailable'))

    await setItem('thunai_elder_mode', 'true')
    expect(window.localStorage.getItem('thunai_elder_mode')).toBe('true')
    expect(await getItem('thunai_elder_mode')).toBe('true')

    await removeItem('thunai_elder_mode')
    expect(await getItem('thunai_elder_mode')).toBeNull()
  })
})
