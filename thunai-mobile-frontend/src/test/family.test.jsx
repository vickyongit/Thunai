import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import FamilyPage from '../pages/FamilyPage.jsx'
import { create, list, remove, testAlert, update } from '../services/contacts.js'

vi.mock('../services/contacts.js', () => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  testAlert: vi.fn(),
}))

vi.mock('../services/storage.js', () => ({
  getItem: vi.fn(async () => null),
  setItem: vi.fn(async () => true),
  removeItem: vi.fn(async () => true),
}))

vi.mock('@capacitor/network', () => ({
  Network: {
    getStatus: vi.fn(async () => ({ connected: true })),
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
  },
}))

function renderFamily() {
  return render(
    <MemoryRouter initialEntries={['/family']}>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <FamilyPage />
        </NetworkStatusProvider>
      </ElderModeProvider>
    </MemoryRouter>
  )
}

const SAMPLE_CONTACTS = [
  {
    id: 'c1',
    name: 'Karthik Sundar',
    phone: '+919876543210',
    relationship: 'son',
    priority: 1,
    notify_on_missed: true,
    consent_confirmed: true,
  },
  {
    id: 'c2',
    name: 'Dr. Priya Nair',
    phone: '9876501234',
    relationship: 'doctor',
    priority: 2,
    notify_on_missed: true,
    consent_confirmed: false,
  },
]

describe('FamilyPage, ContactCard, and ContactForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders loading skeleton, error retry state, and empty state', async () => {
    const user = userEvent.setup()

    let resolveFirst
    list.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )

    renderFamily()
    expect(screen.getByRole('status', { name: /loading trusted contacts/i })).toBeInTheDocument()

    resolveFirst({ ok: false, status: 503, error: { message: 'Server is waking up.' } })
    expect(await screen.findByText('Server is waking up.')).toBeInTheDocument()

    list.mockResolvedValueOnce({ ok: true, status: 200, data: { contacts: [] } })
    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(await screen.findByText(/no trusted contacts yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add trusted contact/i })).toBeInTheDocument()
  })

  it('renders populated contacts with plain priority labels, consent status, and missing optional fields safely', async () => {
    list.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        contacts: [
          ...SAMPLE_CONTACTS,
          { id: 'c3', name: 'Meera', priority: 3, consent_confirmed: true },
        ],
      },
    })

    renderFamily()

    expect(await screen.findByText('Karthik Sundar')).toBeInTheDocument()
    expect(screen.getByText('Primary')).toBeInTheDocument()
    expect(screen.getByText('Secondary')).toBeInTheDocument()
    expect(screen.getByText('Other')).toBeInTheDocument()
    expect(screen.getAllByText('Consent confirmed')).toHaveLength(2)
    expect(screen.getByText('Permission needed')).toBeInTheDocument()
    expect(screen.getByText('+919876543210')).toBeInTheDocument()
    expect(screen.getByText('Meera')).toBeInTheDocument()
  })

  it('requires consent on add, shows server validation details, priority conflict, and max-contacts errors', async () => {
    const user = userEvent.setup()
    list.mockResolvedValue({ ok: true, status: 200, data: { contacts: [] } })

    renderFamily()
    await user.click(await screen.findByRole('button', { name: /add trusted contact/i }))

    await user.type(screen.getByLabelText(/full name/i), 'Arjun')
    await user.type(screen.getByLabelText(/phone number/i), '9876543210')
    await user.type(screen.getByLabelText(/relationship/i), 'son')

    // Missing consent triggers inline validation
    await user.click(screen.getByRole('button', { name: /save contact/i }))
    expect(await screen.findByText(/confirm you have this person’s permission/i)).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()

    await user.click(screen.getByLabelText(/i have this person's permission/i))

    // 1) Server validation details list at top of form
    create.mockResolvedValueOnce({
      ok: false,
      status: 400,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed.',
        details: ['Contact name must be 2–60 characters.', 'Phone must be 10-15 digits.'],
      },
    })
    await user.click(screen.getByRole('button', { name: /save contact/i }))
    expect(await screen.findByText('Validation failed.')).toBeInTheDocument()
    expect(screen.getByText('Contact name must be 2–60 characters.')).toBeInTheDocument()
    expect(screen.getByText('Phone must be 10-15 digits.')).toBeInTheDocument()
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Arjun')

    // 2) Priority conflict (409)
    await user.selectOptions(screen.getByLabelText(/priority/i), '1')
    create.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: 'PRIORITY_CONFLICT',
        message: 'You already have a primary contact. Update or remove it first.',
        details: [],
      },
    })
    await user.click(screen.getByRole('button', { name: /save contact/i }))
    expect(await screen.findByText(/already have a primary contact/i)).toBeInTheDocument()

    // 3) Max-contacts limit (400)
    create.mockResolvedValueOnce({
      ok: false,
      status: 400,
      error: {
        code: 'CONTACT_LIMIT',
        message: 'Maximum of 5 contacts allowed.',
        details: [],
      },
    })
    await user.click(screen.getByRole('button', { name: /save contact/i }))
    expect(await screen.findByText('Maximum of 5 contacts allowed.')).toBeInTheDocument()

    // 4) Success saves and refreshes list
    list.mockResolvedValueOnce({ ok: true, status: 200, data: { contacts: [SAMPLE_CONTACTS[0]] } })
    create.mockResolvedValueOnce({ ok: true, status: 201, data: { contact: SAMPLE_CONTACTS[0] } })
    await user.click(screen.getByRole('button', { name: /save contact/i }))
    expect(await screen.findByText('Karthik Sundar')).toBeInTheDocument()
  })

  it('deletes a contact after in-app confirmation dialog', async () => {
    const user = userEvent.setup()
    list
      .mockResolvedValueOnce({ ok: true, status: 200, data: { contacts: [SAMPLE_CONTACTS[0]] } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { contacts: [] } })
    remove.mockResolvedValue({ ok: true, status: 200, data: {} })

    renderFamily()

    await user.click(await screen.findByRole('button', { name: /delete \(karthik sundar\)/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/remove karthik sundar/i)

    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('c1'))
    expect(await screen.findByText(/no trusted contacts yet/i)).toBeInTheDocument()
  })

  it('sends test alert honestly, disables button while in flight, and handles 429 rate limit', async () => {
    const user = userEvent.setup()
    list.mockResolvedValue({ ok: true, status: 200, data: { contacts: SAMPLE_CONTACTS } })

    let resolveTestAlert
    testAlert.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveTestAlert = resolve
      })
    )

    renderFamily()

    // Contact without consent has test-alert disabled
    const noConsentBtn = await screen.findByRole('button', { name: /send test alert \(dr\. priya nair\)/i })
    expect(noConsentBtn).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /send test alert \(karthik sundar\)/i }))
    const dialog = await screen.findByRole('dialog')
    const confirmBtn = within(dialog).getByRole('button', { name: /send test alert/i })
    await user.click(confirmBtn)

    expect(confirmBtn).toBeDisabled()
    expect(testAlert).toHaveBeenCalledWith('c1')

    resolveTestAlert({
      ok: true,
      status: 200,
      message: 'Test alert sent via sms (log).',
      data: { provider: 'log' },
    })

    expect(await screen.findByText('Test alert sent via sms (log).')).toBeInTheDocument()

    // 429 rate limit
    testAlert.mockResolvedValueOnce({
      ok: false,
      status: 429,
      error: {
        code: 'RATE_LIMIT',
        message: 'Rate limit exceeded: you can send at most 3 test alerts per hour.',
      },
    })

    await user.click(screen.getByRole('button', { name: /send test alert \(karthik sundar\)/i }))
    const dialog2 = await screen.findByRole('dialog')
    await user.click(within(dialog2).getByRole('button', { name: /send test alert/i }))

    expect(await screen.findByText(/at most 3 test alerts per hour/i)).toBeInTheDocument()
  })
})
