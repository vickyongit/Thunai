import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import ReportsPage from '../pages/ReportsPage.jsx'
import { getSummary } from '../services/reports.js'

vi.mock('../services/reports.js', () => ({
  getSummary: vi.fn(),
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

function renderReports() {
  return render(
    <MemoryRouter initialEntries={['/reports']}>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <ReportsPage />
        </NetworkStatusProvider>
      </ElderModeProvider>
    </MemoryRouter>
  )
}

const SAMPLE_REPORT = {
  range: {
    start: '2026-12-03',
    end: '2026-12-09',
    days: 7,
    timezone: 'Asia/Kolkata',
  },
  totals: {
    scheduled: 14,
    taken: 11,
    missed: 2,
    pending: 1,
    late: 1,
    adherence_percent: 85,
    on_time_percent: 77,
  },
  previous: {
    adherence_percent: 78,
    delta_points: 7,
  },
  streak_days: 3,
  daily: [
    { date: '2026-12-08', weekday: 'Tue', taken: 2, missed: 0, pending: 0, late: 0, adherence_percent: 100 },
    { date: '2026-12-09', weekday: 'Wed', taken: 1, missed: 1, pending: 1, late: 1, adherence_percent: 50 },
  ],
  by_medicine: [
    { medicine_id: 'm1', name: 'Metformin', taken: 7, missed: 2, pending: 1, adherence_percent: 78 },
  ],
  by_time_of_day: [
    { bucket: 'morning', taken: 6, missed: 1, adherence_percent: 86 },
  ],
  recent_missed: [
    { date: '2026-12-09', time: '08:00', medicine_name: 'Metformin' },
  ],
}

describe('ReportsPage and ReportCharts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders loading skeleton, error retry state, and empty state', async () => {
    const user = userEvent.setup()

    let resolveFirst
    getSummary.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )

    renderReports()
    expect(screen.getByRole('status', { name: /loading adherence report/i })).toBeInTheDocument()

    resolveFirst({ ok: false, status: 503, error: { message: 'Server waking up.' } })
    expect(await screen.findByText('Server waking up.')).toBeInTheDocument()

    getSummary.mockResolvedValueOnce({
      ok: true,
      status: 200,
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
    })

    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText(/no history yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to medicines/i })).toHaveAttribute('href', '/medicines')
  })

  it('renders populated report, SVG charts with text labels and accessible summaries, and switches ranges', async () => {
    const user = userEvent.setup()
    getSummary
      .mockResolvedValueOnce({ ok: true, status: 200, data: SAMPLE_REPORT })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { ...SAMPLE_REPORT, range: { ...SAMPLE_REPORT.range, days: 14, start: '2026-11-26' } },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { ...SAMPLE_REPORT, range: { ...SAMPLE_REPORT.range, days: 30, start: '2026-11-10' } },
      })

    renderReports()

    expect(await screen.findByText('2026-12-03 – 2026-12-09')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /adherence ring: 85%/i })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /daily bar chart covering 2 days/i })).toBeInTheDocument()
    expect(screen.getByText('Tue')).toBeInTheDocument()
    expect(screen.getByText('Wed')).toBeInTheDocument()
    expect(screen.getByText('3d')).toBeInTheDocument()
    expect(screen.getByText(/\+7 percentage points vs previous period/i)).toBeInTheDocument()
    expect(screen.getByText('77%')).toBeInTheDocument()
    expect(screen.getByText('2026-12-09 · 08:00')).toBeInTheDocument()

    // Toggle table view
    await user.click(screen.getByRole('button', { name: /view as table/i }))
    expect(screen.getByRole('table', { name: /daily doses table/i })).toBeInTheDocument()
    expect(screen.getByText('2026-12-08')).toBeInTheDocument()

    // Switch ranges (7 -> 14 -> 30)
    const btn14 = screen.getByRole('button', { name: /14 days/i })
    await user.click(btn14)
    await waitFor(() => expect(getSummary).toHaveBeenCalledWith(14))
    expect(btn14).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('2026-11-26 – 2026-12-09')).toBeInTheDocument()

    const btn30 = screen.getByRole('button', { name: /30 days/i })
    await user.click(btn30)
    await waitFor(() => expect(getSummary).toHaveBeenCalledWith(30))
    expect(btn30).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows "No data yet" instead of 0% when adherence_percent is null, and ignores missing optional fields', async () => {
    getSummary.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        totals: {
          scheduled: 2,
          taken: 0,
          missed: 0,
          pending: 2,
          adherence_percent: null,
          on_time_percent: null,
        },
        daily: [{ date: '2026-12-09', weekday: 'Wed', taken: 0, missed: 0, pending: 2, adherence_percent: null }],
      },
    })

    renderReports()

    expect(await screen.findByRole('img', { name: /adherence ring: no data yet/i })).toBeInTheDocument()
    expect(screen.getAllByText('No data yet').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('0%')).not.toBeInTheDocument()
    expect(screen.getByText('Pending / upcoming: 2')).toBeInTheDocument()
  })
})
