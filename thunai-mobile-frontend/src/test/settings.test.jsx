import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShellRoutes } from '../App.jsx'
import { AuthProvider } from '../context/AuthContext.jsx'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import { changePassword, deleteAccount, logoutAllDevices } from '../services/account.js'
import { setAppConfigForTest } from '../services/api.js'
import { resolveAppConfig } from '../services/config.js'
import { get as getProfile, update as updateProfile } from '../services/profile.js'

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

vi.mock('../services/profile.js', () => ({
  get: vi.fn(),
  update: vi.fn(),
}))

vi.mock('../services/account.js', () => ({
  changePassword: vi.fn(),
  logoutAllDevices: vi.fn(),
  deleteAccount: vi.fn(),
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

function renderSettings(userPayload = { id: 'u1', name: 'Sundar', email: 'sundar@example.com' }) {
  mockStorage.set('thunai_token', 'jwt-initial')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { user: userPayload },
      }),
    }))
  )

  return render(
    <MemoryRouter initialEntries={['/settings']}>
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

describe('SettingsPage — Profile, Display, Security, Privacy, and Account Deletion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockStorage.clear()
    setAppConfigForTest(
      resolveAppConfig({
        VITE_API_URL: 'https://api.example.com',
        VITE_WEB_URL: 'https://web.example.com',
      })
    )
    getProfile.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        user: {
          id: 'u1',
          name: 'Sundar',
          email: 'sundar@example.com',
          language: 'en',
          elder_mode: false,
        },
      },
    })
  })

  it('saves profile edits, handles missing optional fields, and displays validation errors', async () => {
    const user = userEvent.setup()
    renderSettings()

    const nameInput = await screen.findByLabelText(/full name/i)
    await waitFor(() => expect(getProfile).toHaveBeenCalled())
    await user.clear(nameInput)
    await user.type(nameInput, 'A') // too short client-side
    await user.click(screen.getByRole('button', { name: /save profile/i }))

    expect(await screen.findByText(/name must be 2–60 characters/i)).toBeInTheDocument()
    expect(updateProfile).not.toHaveBeenCalled()

    // Server error with details array
    await user.clear(nameInput)
    await user.type(nameInput, 'Sundar Rajan')
    updateProfile.mockResolvedValueOnce({
      ok: false,
      status: 400,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed.',
        details: ['Phone must be 10-15 digits.'],
      },
    })
    await user.click(screen.getByRole('button', { name: /save profile/i }))
    expect(await screen.findByText('Phone must be 10-15 digits.')).toBeInTheDocument()

    // Successful save
    updateProfile.mockResolvedValueOnce({
      ok: true,
      status: 200,
      message: 'Profile saved successfully.',
      data: {
        user: {
          id: 'u1',
          name: 'Sundar Rajan',
          email: 'sundar@example.com',
          phone: '+919876543210',
          age: 68,
          language: 'en',
          elder_mode: false,
        },
      },
    })
    await user.type(screen.getByLabelText(/phone/i), '+919876543210')
    await user.type(screen.getByLabelText(/^age/i), '68')
    await user.click(screen.getByRole('button', { name: /save profile/i }))

    expect(await screen.findByText('Profile saved successfully.')).toBeInTheDocument()
  })

  it('toggles Elder Mode on root element and saves elder_mode and language via profile API', async () => {
    const user = userEvent.setup()
    updateProfile.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        user: { id: 'u1', name: 'Sundar', email: 'sundar@example.com', elder_mode: true, language: 'ta' },
      },
    })

    renderSettings()

    const elderSwitch = await screen.findByRole('switch', { name: /elder mode/i })
    await user.click(elderSwitch)

    expect(document.documentElement.classList.contains('elder-mode')).toBe(true)
    expect(mockStorage.get('thunai_elder_mode')).toBe('true')
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ elder_mode: true }))

    await user.selectOptions(screen.getByLabelText(/language preference/i), 'ta')
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ language: 'ta' }))
  })

  it('handles change password success and wrong-password failure, plus logout-all devices', async () => {
    const user = userEvent.setup()
    renderSettings()

    const curPw = await screen.findByLabelText(/current password/i)
    const newPw = screen.getByLabelText(/new password/i)

    // Wrong password failure
    changePassword.mockResolvedValueOnce({
      ok: false,
      status: 401,
      error: { code: 'INVALID_PASSWORD', message: 'Current password is incorrect.' },
    })

    await user.type(curPw, 'WrongPass1')
    await user.type(newPw, 'BetterPass2')
    await user.click(screen.getByRole('button', { name: /update password/i }))

    expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument()

    // Success updates stored token and clears inputs
    changePassword.mockResolvedValueOnce({
      ok: true,
      status: 200,
      message: 'Password changed successfully. Other devices have been signed out.',
      data: { token: 'rotated-jwt-1', user: { id: 'u1', name: 'Sundar', email: 'sundar@example.com' } },
    })
    await user.clear(curPw)
    await user.type(curPw, 'RightPass1')
    await user.click(screen.getByRole('button', { name: /update password/i }))

    expect(await screen.findByText(/password changed successfully/i)).toBeInTheDocument()
    expect(mockStorage.get('thunai_token')).toBe('rotated-jwt-1')

    // Log out of all devices updates token without logging out
    logoutAllDevices.mockResolvedValueOnce({
      ok: true,
      status: 200,
      message: 'Signed out of all other devices.',
      data: { token: 'rotated-jwt-2', user: { id: 'u1', name: 'Sundar', email: 'sundar@example.com' } },
    })
    await user.click(screen.getByRole('button', { name: /log out of all devices/i }))

    expect(await screen.findByText('Signed out of all other devices.')).toBeInTheDocument()
    expect(mockStorage.get('thunai_token')).toBe('rotated-jwt-2')
  })

  it('handles wrong password on delete account and clears storage + returns to login on success', async () => {
    const user = userEvent.setup()
    renderSettings()

    await user.click(await screen.findByRole('button', { name: /delete my account/i }))
    const dialog = await screen.findByRole('dialog')

    deleteAccount.mockResolvedValueOnce({
      ok: false,
      status: 401,
      error: { code: 'INVALID_PASSWORD', message: 'Password is incorrect.' },
    })

    await user.type(within(dialog).getByLabelText(/enter your password/i), 'WrongPass1')
    await user.click(within(dialog).getByRole('button', { name: /permanently delete/i }))

    expect(await within(dialog).findByText('Password is incorrect.')).toBeInTheDocument()
    expect(mockStorage.has('thunai_token')).toBe(true)

    // Correct password clears storage and goes to login
    deleteAccount.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { deleted: { user: 1 } },
    })

    const pwField = within(dialog).getByLabelText(/enter your password/i)
    await user.clear(pwField)
    await user.type(pwField, 'RightPass1')
    await user.click(within(dialog).getByRole('button', { name: /permanently delete/i }))

    await waitFor(() => expect(mockStorage.has('thunai_token')).toBe(false))
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument()
  })
})
