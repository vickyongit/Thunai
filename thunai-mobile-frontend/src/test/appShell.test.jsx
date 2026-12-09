import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShellRoutes } from '../App.jsx'
import { AuthProvider } from '../context/AuthContext.jsx'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import { setAppConfigForTest } from '../services/api.js'
import { resolveAppConfig } from '../services/config.js'
import { createBackButtonHandler } from '../utils/backButton.js'

const mockStorage = new Map()

vi.mock('../services/storage.js', () => ({
  getItem: vi.fn(async (key) => (mockStorage.has(key) ? mockStorage.get(key) : null)),
  setItem: vi.fn(async (key, val) => {
    mockStorage.set(key, val)
    return true
  }),
  removeItem: vi.fn(async (key) => {
    mockStorage.delete(key)
    return true
  }),
}))

vi.mock('@capacitor/network', () => ({
  Network: {
    getStatus: vi.fn(async () => ({ connected: true })),
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
  },
}))

describe('App Shell, 5 Tabs, Elder Mode, and Back Button Logic', () => {
  beforeEach(() => {
    mockStorage.clear()
    mockStorage.set('thunai_token', 'valid-token')
    setAppConfigForTest(
      resolveAppConfig({
        VITE_API_URL: 'https://api.example.com',
        VITE_WEB_URL: 'https://web.example.com',
      })
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/api/doses/today')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                date: '2026-12-09',
                timezone: 'Asia/Kolkata',
                server_time: '2026-12-09T05:30:00+00:00',
                summary: { total: 0, taken: 0, pending: 0, missed: 0 },
                doses: [],
              },
            }),
          }
        }
        if (String(url).includes('/api/medicines')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: { medicines: [] },
            }),
          }
        }
        if (String(url).includes('/api/contacts')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: { contacts: [] },
            }),
          }
        }
        if (String(url).includes('/api/reports/summary')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                range: { start: '2026-12-03', end: '2026-12-09', days: 7, timezone: 'Asia/Kolkata' },
                totals: { scheduled: 0, taken: 0, missed: 0, pending: 0, late: 0, adherence_percent: null, on_time_percent: null },
                previous: { adherence_percent: null, delta_points: null },
                streak_days: 0,
                daily: [],
                by_medicine: [],
                by_time_of_day: [],
                recent_missed: [],
              },
            }),
          }
        }
        if (String(url).includes('/api/profile')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                user: { id: 'u1', name: 'Anand', email: 'anand@example.com', elder_mode: false, language: 'en' },
              },
            }),
          }
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: { id: 'u1', name: 'Anand', email: 'anand@example.com' },
            },
          }),
        }
      })
    )
  })

  it('renders all 5 bottom tabs and navigates between screens and More', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/today']}>
        <ElderModeProvider>
          <NetworkStatusProvider>
            <AuthProvider>
              <AppShellRoutes />
            </AuthProvider>
          </NetworkStatusProvider>
        </ElderModeProvider>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: /^today$/i })).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: /primary navigation/i })
    expect(nav).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Medicines' }))
    expect(await screen.findByRole('heading', { name: /^medicines$/i })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Family' }))
    expect(await screen.findByRole('heading', { name: /^family$/i })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Reports' }))
    expect(await screen.findByRole('heading', { name: /^reports$/i })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'More' }))
    expect(await screen.findByText('Anand')).toBeInTheDocument()
    expect(screen.getByText('anand@example.com')).toBeInTheDocument()
    expect(screen.getByText(/v0\.1\.0/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /coach/i })).toHaveAttribute('href', '/coach')

    await user.click(screen.getByRole('link', { name: /settings/i }))
    expect(await screen.findByRole('heading', { name: /^settings$/i })).toBeInTheDocument()

    const elderSwitch = await screen.findByRole('switch', { name: /elder mode/i })
    expect(elderSwitch).toHaveAttribute('aria-checked', 'false')
    await user.click(elderSwitch)
    expect(elderSwitch).toHaveAttribute('aria-checked', 'true')
    expect(document.documentElement.classList.contains('elder-mode')).toBe(true)
  })

  it('handles Android back button: goes back on sub-screens and requires double press within 2s on root tabs', () => {
    let pathname = '/details'
    let clock = 1000
    const goBack = vi.fn()
    const exitApp = vi.fn()
    const showToast = vi.fn()

    const handleBack = createBackButtonHandler({
      getPathname: () => pathname,
      canGoBack: () => true,
      goBack,
      exitApp,
      showToast,
      now: () => clock,
      windowMs: 2000,
    })

    // Non-root path navigates back
    expect(handleBack({ canGoBack: true })).toBe('navigated_back')
    expect(goBack).toHaveBeenCalledTimes(1)
    expect(exitApp).not.toHaveBeenCalled()

    // On a root tab: first press shows toast
    pathname = '/today'
    expect(handleBack({ canGoBack: true })).toBe('prompted_exit')
    expect(showToast).toHaveBeenCalledWith('Press back again to exit')
    expect(exitApp).not.toHaveBeenCalled()

    // Press after >2000ms resets and prompts again instead of exiting
    clock = 3500
    expect(handleBack({ canGoBack: true })).toBe('prompted_exit')
    expect(exitApp).not.toHaveBeenCalled()

    // Second press within 2000ms exits
    clock = 4500
    expect(handleBack({ canGoBack: true })).toBe('exited')
    expect(exitApp).toHaveBeenCalledTimes(1)
  })
})
