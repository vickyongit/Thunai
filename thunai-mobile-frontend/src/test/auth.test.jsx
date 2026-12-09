import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShellRoutes } from '../App.jsx'
import { AuthProvider } from '../context/AuthContext.jsx'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import { setAppConfigForTest } from '../services/api.js'
import { resolveAppConfig } from '../services/config.js'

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

vi.mock('@capacitor/browser', () => ({
  Browser: {
    open: vi.fn(async () => {}),
  },
}))

const EMPTY_TODAY_RESPONSE = {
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

function renderWithRouter(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <AuthProvider>
            <AppShellRoutes />
          </AuthProvider>
        </NetworkStatusProvider>
      </ElderModeProvider>
    </MemoryRouter>
  )
}

describe('AuthContext, ProtectedRoute, LoginPage, and SignupPage', () => {
  beforeEach(() => {
    mockStorage.clear()
    setAppConfigForTest(
      resolveAppConfig({
        VITE_API_URL: 'https://api.example.com',
        VITE_WEB_URL: 'https://web.example.com',
      })
    )
    vi.unstubAllGlobals()
  })

  it('redirects unauthenticated users from ProtectedRoute to /login', async () => {
    renderWithRouter(['/today'])
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument()
  })

  it('restores an existing session via /api/auth/me and lands on Today tab', async () => {
    mockStorage.set('thunai_token', 'valid-token')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/api/doses/today')) return EMPTY_TODAY_RESPONSE
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: { id: 'u1', name: 'Meenakshi', email: 'meenakshi@example.com' },
            },
          }),
        }
      })
    )

    renderWithRouter(['/today'])
    expect(await screen.findByRole('heading', { name: /^today$/i })).toBeInTheDocument()
    expect(await screen.findByText(/no medicines scheduled today/i)).toBeInTheDocument()
  })

  it('handles login success and shows backend error on invalid login', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('/api/doses/today')) return EMPTY_TODAY_RESPONSE
      if (fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/auth/login')).length === 1) {
        return {
          ok: false,
          status: 401,
          json: async () => ({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Invalid email or password.' },
          }),
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            token: 'fresh-jwt',
            user: { id: 'u2', name: 'Raman', email: 'raman@example.com' },
          },
        }),
      }
    })
    vi.stubGlobal('fetch', fetchMock)

    renderWithRouter(['/login'])
    const emailInput = await screen.findByLabelText(/email/i)
    const passwordInput = screen.getByLabelText(/^password/i)

    await user.type(emailInput, 'raman@example.com')
    await user.type(passwordInput, 'WrongPass1')
    await user.click(screen.getByRole('button', { name: /log in/i }))

    expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument()

    await user.clear(passwordInput)
    await user.type(passwordInput, 'CorrectPass1')
    await user.click(screen.getByRole('button', { name: /log in/i }))

    expect(await screen.findByRole('heading', { name: /^today$/i })).toBeInTheDocument()
    expect(mockStorage.get('thunai_token')).toBe('fresh-jwt')
  })

  it('validates signup form fields and sends terms_accepted on valid submit', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('/api/doses/today')) return EMPTY_TODAY_RESPONSE
      return {
        ok: true,
        status: 201,
        json: async () => ({
          success: true,
          data: {
            token: 'signup-jwt',
            user: { id: 'u3', name: 'Kavitha', email: 'kavitha@example.com' },
          },
        }),
      }
    })
    vi.stubGlobal('fetch', fetchMock)

    renderWithRouter(['/signup'])

    await user.click(await screen.findByRole('button', { name: /create account/i }))
    expect(await screen.findByText(/name must be 2–60 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/email is required/i)).toBeInTheDocument()
    expect(screen.getByText(/password is required/i)).toBeInTheDocument()
    expect(screen.getByText(/must agree to the terms/i)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/full name/i), 'Kavitha')
    await user.type(screen.getByLabelText(/email/i), 'kavitha@example.com')
    await user.type(screen.getByLabelText(/^password/i), 'Pass1234')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(await screen.findByRole('heading', { name: /^today$/i })).toBeInTheDocument()
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(sentBody).toEqual({
      name: 'Kavitha',
      email: 'kavitha@example.com',
      password: 'Pass1234',
      terms_accepted: true,
    })
  })

  it('logs out from More tab after confirmation and clears session', async () => {
    const user = userEvent.setup()
    mockStorage.set('thunai_token', 'active-token')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            user: { id: 'u1', name: 'Sundar', email: 'sundar@example.com' },
          },
        }),
      }))
    )

    renderWithRouter(['/more'])

    expect(await screen.findByText('Sundar')).toBeInTheDocument()
    expect(screen.getByText('sundar@example.com')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /log out/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: /^log out$/i }))

    await waitFor(() => {
      expect(mockStorage.has('thunai_token')).toBe(false)
    })
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument()
  })
})
