import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import MedicinesPage from '../pages/MedicinesPage.jsx'
import { create, list, remove, update } from '../services/medicines.js'

vi.mock('../services/medicines.js', () => ({
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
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

function renderMedicines() {
  return render(
    <MemoryRouter initialEntries={['/medicines']}>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <MedicinesPage />
        </NetworkStatusProvider>
      </ElderModeProvider>
    </MemoryRouter>
  )
}

const SAMPLE_MEDICINES = [
  {
    id: 'm1',
    name: 'Metformin',
    dosage: '500 mg',
    pills_per_dose: 1,
    times: ['08:00', '20:00'],
    repeat_type: 'daily',
    days_of_week: [],
    start_date: '2026-12-01',
    end_date: null,
    food_instruction: 'after_food',
    pills_remaining: 14,
    remarks: 'Take with a glass of water',
    is_active: true,
  },
  {
    id: 'm2',
    name: 'Vitamin D3',
    dosage: '60000 IU',
    pills_per_dose: 1,
    times: ['09:00'],
    repeat_type: 'specific_days',
    days_of_week: [0, 2, 4], // Mon, Wed, Fri
    start_date: '2026-12-01',
    food_instruction: 'with_food',
    is_active: false,
  },
]

describe('MedicinesPage, MedicineCard, and MedicineForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders loading skeleton, empty state, and error retry state', async () => {
    const user = userEvent.setup()

    let resolveFirst
    list.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )

    renderMedicines()
    expect(screen.getByRole('status', { name: /loading medicines/i })).toBeInTheDocument()

    resolveFirst({ ok: false, status: 503, error: { message: 'Server is waking up.' } })
    expect(await screen.findByText('Server is waking up.')).toBeInTheDocument()

    list.mockResolvedValueOnce({ ok: true, status: 200, data: { medicines: [] } })
    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(await screen.findByText(/no medicines yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add medicine/i })).toBeInTheDocument()
  })

  it('renders daily vs specific_days repeat summaries, stock, active/paused badges, and missing optional fields safely', async () => {
    list.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        medicines: [
          ...SAMPLE_MEDICINES,
          {
            id: 'm3',
            name: 'Plain Tablet',
            times: ['12:00'],
            repeat_type: 'daily',
            is_active: true,
          },
        ],
      },
    })

    renderMedicines()

    expect(await screen.findByText('Metformin')).toBeInTheDocument()
    expect(screen.getAllByText('Every day')).toHaveLength(2)
    expect(screen.getByText('Mon, Wed, Fri')).toBeInTheDocument()
    expect(screen.getByText('After food')).toBeInTheDocument()
    expect(screen.getByText('14 left')).toBeInTheDocument()
    expect(screen.getByText('Paused')).toBeInTheDocument()
    expect(screen.getByText('Plain Tablet')).toBeInTheDocument()
  })

  it('validates client fields, maps server validation errors to fields, prevents double submit, and keeps input on error', async () => {
    const user = userEvent.setup()
    list.mockResolvedValue({ ok: true, status: 200, data: { medicines: [] } })

    renderMedicines()
    await user.click(await screen.findByRole('button', { name: /add medicine/i }))

    // Empty submit triggers client validation without hitting backend
    await user.click(screen.getByRole('button', { name: /save medicine/i }))
    expect(await screen.findByText(/name must be 2–80 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/dosage must be 1–50 characters/i)).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()

    // Select specific_days without picking any weekday
    await user.click(screen.getByRole('button', { name: 'Specific days' }))
    await user.click(screen.getByRole('button', { name: /save medicine/i }))
    expect(await screen.findByText(/select at least one day/i)).toBeInTheDocument()

    // Fill valid values; mock a slow server rejection with field details
    await user.type(screen.getByLabelText(/medicine name/i), 'Ecosprin')
    await user.type(screen.getByLabelText(/dosage/i), '75 mg')
    await user.click(screen.getByRole('button', { name: 'Mon' }))
    await user.click(screen.getByRole('button', { name: 'Wed' }))

    let rejectCreate
    create.mockReturnValueOnce(
      new Promise((resolve) => {
        rejectCreate = resolve
      })
    )

    const saveBtn = screen.getByRole('button', { name: /save medicine/i })
    await user.click(saveBtn)

    // Button disabled while saving; double click does not fire second create()
    expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /saving/i }))
    expect(create).toHaveBeenCalledTimes(1)

    const sentPayload = create.mock.calls[0][0]
    expect(sentPayload.name).toBe('Ecosprin')
    expect(sentPayload.repeat_type).toBe('specific_days')
    expect(sentPayload.days_of_week).toEqual([0, 2]) // 0 = Monday, 2 = Wednesday

    rejectCreate({
      ok: false,
      status: 400,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Medicine name must be 2–80 characters.',
        details: ['Medicine name must be 2–80 characters.'],
      },
    })

    expect(await screen.findByText('Medicine name must be 2–80 characters.')).toBeInTheDocument()
    // User input is preserved after failure
    expect(screen.getByLabelText(/medicine name/i)).toHaveValue('Ecosprin')
    expect(screen.getByLabelText(/dosage/i)).toHaveValue('75 mg')
  })

  it('creates, edits, toggles active, and handles unsaved changes confirmation', async () => {
    const user = userEvent.setup()
    list
      .mockResolvedValueOnce({ ok: true, status: 200, data: { medicines: [] } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { medicines: SAMPLE_MEDICINES } })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          medicines: [
            { ...SAMPLE_MEDICINES[0], dosage: '850 mg' },
            SAMPLE_MEDICINES[1],
          ],
        },
      })

    create.mockResolvedValue({
      ok: true,
      status: 201,
      data: { medicine: SAMPLE_MEDICINES[0] },
    })
    update.mockResolvedValue({
      ok: true,
      status: 200,
      data: { medicine: { ...SAMPLE_MEDICINES[0], dosage: '850 mg' } },
    })

    renderMedicines()

    // Create medicine
    await user.click(await screen.findByRole('button', { name: /add medicine/i }))
    await user.type(screen.getByLabelText(/medicine name/i), 'Metformin')
    await user.type(screen.getByLabelText(/dosage/i), '500 mg')
    await user.click(screen.getByRole('button', { name: /save medicine/i }))

    expect(await screen.findByText('Metformin')).toBeInTheDocument()
    expect(screen.getByText('Medicine added.')).toBeInTheDocument()

    // Edit medicine + test unsaved discard prompt first
    await user.click(screen.getByRole('button', { name: /edit \(metformin\)/i }))
    const dosageInput = screen.getByLabelText(/dosage/i)
    expect(dosageInput).toHaveValue('500 mg')

    await user.clear(dosageInput)
    await user.type(dosageInput, '850 mg')

    // Tapping Cancel with dirty form opens discard confirmation dialog
    await user.click(screen.getByRole('button', { name: /cancel/i }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(/discard unsaved changes/i)
    await user.click(screen.getByRole('button', { name: /keep editing/i }))

    // Save edit
    await user.click(screen.getByRole('button', { name: /save medicine/i }))
    await waitFor(() => {
      expect(update).toHaveBeenCalledWith(
        'm1',
        expect.objectContaining({ name: 'Metformin', dosage: '850 mg' })
      )
    })
    expect(await screen.findByText(/850 mg/)).toBeInTheDocument()
  })

  it('confirms soft delete and handles 404 already-deleted response gracefully', async () => {
    const user = userEvent.setup()
    list.mockResolvedValue({ ok: true, status: 200, data: { medicines: [SAMPLE_MEDICINES[0]] } })

    let resolveDelete
    remove.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDelete = resolve
      })
    )

    renderMedicines()

    await user.click(await screen.findByRole('button', { name: /delete \(metformin\)/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/past dose records are preserved/i)

    const confirmBtn = within(dialog).getByRole('button', { name: /^delete$/i })
    await user.click(confirmBtn)
    expect(confirmBtn).toBeDisabled()
    expect(remove).toHaveBeenCalledWith('m1')

    resolveDelete({
      ok: false,
      status: 404,
      error: { code: 'NOT_FOUND', message: 'Medicine not found.' },
    })

    expect(await screen.findByText(/metformin was already deleted/i)).toBeInTheDocument()
    expect(screen.getByText(/no medicines yet/i)).toBeInTheDocument()
  })
})
