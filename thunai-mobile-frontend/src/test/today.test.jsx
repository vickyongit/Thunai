import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import TodayPage from '../pages/TodayPage.jsx'
import { getToday, takeDose, undoDose } from '../services/doses.js'
import { formatDoseStatusDetail } from '../utils/doseTime.js'

vi.mock('../services/doses.js', () => ({
  getToday: vi.fn(),
  takeDose: vi.fn(),
  undoDose: vi.fn(),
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

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
  },
}))

function renderToday() {
  return render(
    <MemoryRouter initialEntries={['/today']}>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <TodayPage />
        </NetworkStatusProvider>
      </ElderModeProvider>
    </MemoryRouter>
  )
}

function buildSchedule(doses, summaryOverride = null) {
  const taken = doses.filter((d) => d.status === 'taken').length
  const missed = doses.filter((d) => d.status === 'missed').length
  const pending = doses.length - taken - missed
  return {
    date: '2026-12-09',
    timezone: 'Asia/Kolkata',
    server_time: '2026-12-09T09:00:00+00:00',
    summary: summaryOverride || { total: doses.length, taken, pending, missed },
    doses,
  }
}

describe('TodayPage and DoseTime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders loading skeleton while getToday is pending', async () => {
    let resolvePending
    getToday.mockReturnValue(
      new Promise((resolve) => {
        resolvePending = resolve
      })
    )

    renderToday()
    expect(screen.getByRole('status', { name: /loading today's schedule/i })).toBeInTheDocument()

    resolvePending({ ok: true, data: buildSchedule([]) })
    expect(await screen.findByText(/no medicines scheduled today/i)).toBeInTheDocument()
  })

  it('renders empty state with link to Medicines tab when there are no doses', async () => {
    getToday.mockResolvedValue({ ok: true, data: buildSchedule([]) })

    renderToday()

    expect(await screen.findByText(/no medicines scheduled today/i)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /go to medicines/i })
    expect(link).toHaveAttribute('href', '/medicines')
  })

  it('renders error state and retries loading on Retry tap', async () => {
    const user = userEvent.setup()
    getToday
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        error: { code: 'SERVER_UNAVAILABLE', message: 'The server is still starting up.' },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: buildSchedule([
          {
            id: 'd1',
            name: 'Metformin',
            dosage: '500 mg',
            pills_per_dose: 1,
            food_instruction: 'after_food',
            scheduled_time: '14:30',
            scheduled_at: '2026-12-09T09:00:00+00:00',
            status: 'pending',
            taken_at: null,
            was_late: false,
          },
        ]),
      })

    renderToday()

    expect(await screen.findByText('The server is still starting up.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(await screen.findByText('Metformin')).toBeInTheDocument()
    expect(getToday).toHaveBeenCalledTimes(2)
  })

  it('renders populated doses ordered by time with countdown, missed late duration, and progress', async () => {
    // Freeze Date.now near server_time so relative countdowns are deterministic
    const fakeNowMs = new Date('2026-12-09T09:00:00+00:00').getTime()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fakeNowMs)

    try {
      getToday.mockResolvedValue({
        ok: true,
        data: buildSchedule([
          {
            id: 'd-pending',
            name: 'Atorvastatin',
            dosage: '10 mg',
            pills_per_dose: 1,
            food_instruction: 'before_food',
            scheduled_time: '15:00',
            scheduled_at: '2026-12-09T09:30:00+00:00', // +30 min
            status: 'pending',
            taken_at: null,
            was_late: false,
          },
          {
            id: 'd-missed',
            name: 'Amlodipine',
            dosage: '5 mg',
            pills_per_dose: 2,
            food_instruction: 'any',
            scheduled_time: '13:45',
            scheduled_at: '2026-12-09T08:15:00+00:00', // -45 min
            status: 'missed',
            taken_at: null,
            was_late: false,
          },
        ]),
      })

      renderToday()

      expect(await screen.findByText('Amlodipine')).toBeInTheDocument()
      expect(screen.getByText('Atorvastatin')).toBeInTheDocument()

      // Ordered earliest first (Amlodipine before Atorvastatin)
      const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
      expect(headings).toEqual(['Amlodipine', 'Atorvastatin'])

      // Progress: 0 / 1 resolved taken, 2 scheduled today
      expect(screen.getByText(/0 \/ 1 resolved taken/i)).toBeInTheDocument()
      expect(screen.getByText(/2 scheduled today/i)).toBeInTheDocument()

      // Countdown for pending vs missed
      expect(screen.getByText('Late by 45 min')).toBeInTheDocument()
      expect(screen.getByText('In 30 min')).toBeInTheDocument()
      expect(screen.getByText(/5 mg · 2 pills/)).toBeInTheDocument()
      expect(screen.getByText(/10 mg · 1 pill · Before food/)).toBeInTheDocument()
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('optimistically takes a dose, prevents double taps while in flight, and merges server response', async () => {
    const user = userEvent.setup()
    getToday.mockResolvedValue({
      ok: true,
      data: buildSchedule([
        {
          id: 'd1',
          name: 'Metformin',
          dosage: '500 mg',
          pills_per_dose: 1,
          food_instruction: 'after_food',
          scheduled_time: '14:30',
          scheduled_at: '2026-12-09T09:00:00+00:00',
          status: 'pending',
          taken_at: null,
          was_late: false,
        },
      ]),
    })

    let resolveTake
    takeDose.mockReturnValue(
      new Promise((resolve) => {
        resolveTake = resolve
      })
    )

    renderToday()

    const takeBtn = await screen.findByRole('button', { name: /mark as taken \(metformin\)/i })
    await user.click(takeBtn)

    // Optimistic transition immediately switches to Undo and disables while request is in flight
    const busyUndoBtn = await screen.findByRole('button', { name: /undo \(metformin\)/i })
    expect(busyUndoBtn).toBeDisabled()
    await user.click(busyUndoBtn)
    expect(takeDose).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/1 \/ 1 resolved taken/i)).toBeInTheDocument()

    resolveTake({
      ok: true,
      status: 200,
      data: {
        id: 'd1',
        status: 'taken',
        taken_at: '2026-12-09T09:01:00+00:00',
        was_late: false,
      },
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /undo \(metformin\)/i })).not.toBeDisabled()
    })
  })

  it('rolls back optimistic take and shows server error message when too early', async () => {
    const user = userEvent.setup()
    getToday.mockResolvedValue({
      ok: true,
      data: buildSchedule([
        {
          id: 'd1',
          name: 'Metformin',
          dosage: '500 mg',
          pills_per_dose: 1,
          food_instruction: 'after_food',
          scheduled_time: '20:00',
          scheduled_at: '2026-12-09T14:30:00+00:00',
          status: 'pending',
          taken_at: null,
          was_late: false,
        },
      ]),
    })

    takeDose.mockResolvedValue({
      ok: false,
      status: 400,
      error: { code: 'BAD_REQUEST', message: 'Too early to take this dose' },
    })

    renderToday()

    await user.click(await screen.findByRole('button', { name: /mark as taken \(metformin\)/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Too early to take this dose')
    // Rolled back to pending and Mark as Taken button restored
    expect(screen.getByRole('button', { name: /mark as taken \(metformin\)/i })).toBeInTheDocument()
    expect(screen.getByText(/0 \/ 0 resolved taken/i)).toBeInTheDocument()
  })

  it('supports undo with disabled button while in flight', async () => {
    const user = userEvent.setup()
    getToday.mockResolvedValue({
      ok: true,
      data: buildSchedule([
        {
          id: 'd1',
          name: 'Aspirin',
          dosage: '75 mg',
          pills_per_dose: 1,
          food_instruction: 'after_food',
          scheduled_time: '08:00',
          scheduled_at: '2026-12-09T02:30:00+00:00',
          status: 'taken',
          taken_at: '2026-12-09T02:31:00+00:00',
          was_late: false,
        },
      ]),
    })

    let resolveUndo
    undoDose.mockReturnValue(
      new Promise((resolve) => {
        resolveUndo = resolve
      })
    )

    renderToday()

    await user.click(await screen.findByRole('button', { name: /undo \(aspirin\)/i }))

    const pendingBtn = await screen.findByRole('button', { name: /mark as taken \(aspirin\)/i })
    expect(pendingBtn).toBeDisabled()
    expect(undoDose).toHaveBeenCalledTimes(1)

    resolveUndo({
      ok: true,
      status: 200,
      data: { id: 'd1', status: 'pending', taken_at: null, was_late: false },
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /mark as taken \(aspirin\)/i })).not.toBeDisabled()
    })
  })

  it('computes countdown text cleanly for pending due now vs missed vs taken late and tolerates missing fields', async () => {
    const baseNow = new Date('2026-12-09T09:00:00+00:00').getTime()

    expect(
      formatDoseStatusDetail({
        scheduledAt: '2026-12-09T09:03:00+00:00',
        status: 'pending',
        nowMs: baseNow,
      })
    ).toBe('Due now')

    expect(
      formatDoseStatusDetail({
        scheduledAt: '2026-12-09T08:00:00+00:00',
        status: 'missed',
        nowMs: baseNow,
      })
    ).toBe('Late by 1h')

    expect(
      formatDoseStatusDetail({
        scheduledAt: '2026-12-09T08:00:00+00:00',
        status: 'taken',
        wasLate: true,
        takenAt: '2026-12-09T08:20:00+00:00',
        nowMs: baseNow,
      })
    ).toContain('· Late')

    // Missing optional fields on API response must not crash
    getToday.mockResolvedValue({
      ok: true,
      data: {
        doses: [
          {
            id: 'd-minimal',
            name: 'Vitamin D',
            status: 'pending',
          },
        ],
      },
    })

    renderToday()
    expect(await screen.findByText('Vitamin D')).toBeInTheDocument()
    expect(screen.getByText('Scheduled today')).toBeInTheDocument()
  })
})
