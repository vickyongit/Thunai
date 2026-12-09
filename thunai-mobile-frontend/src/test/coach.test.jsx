import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElderModeProvider } from '../context/ElderModeContext.jsx'
import { NetworkStatusProvider } from '../context/NetworkStatusContext.jsx'
import CoachPage from '../pages/CoachPage.jsx'
import { getToday, refresh as refreshCoach } from '../services/coach.js'

vi.mock('../services/coach.js', () => ({
  getToday: vi.fn(),
  refresh: vi.fn(),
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

function renderCoach() {
  return render(
    <MemoryRouter initialEntries={['/coach']}>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <CoachPage />
        </NetworkStatusProvider>
      </ElderModeProvider>
    </MemoryRouter>
  )
}

const SAMPLE_COACH = {
  date: '2026-12-09',
  language: 'en',
  source: 'fallback',
  summary: 'You completed 85% of your scheduled doses this week.',
  tips: [
    {
      category: 'routine',
      title: 'Link medicines with meals',
      text: 'Keep evening tablets near your dining table water glass.',
    },
    {
      category: 'hydration',
      title: 'Stay hydrated',
      text: 'Sip water regularly through the afternoon.',
    },
  ],
  disclaimer: 'General wellness tips, not medical advice. Ask your doctor about your medicines.',
  can_refresh: true,
  refreshes_left: 2,
}

describe('CoachPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders loading skeleton, error retry state, and populated tip with safety line', async () => {
    const user = userEvent.setup()

    let resolveFirst
    getToday.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )

    renderCoach()
    expect(screen.getByRole('status', { name: /loading daily wellness tips/i })).toBeInTheDocument()

    resolveFirst({ ok: false, status: 503, error: { message: 'Could not reach coach service.' } })
    expect(await screen.findByText('Could not reach coach service.')).toBeInTheDocument()

    getToday.mockResolvedValueOnce({ ok: true, status: 200, data: SAMPLE_COACH })
    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(await screen.findByText(SAMPLE_COACH.summary)).toBeInTheDocument()
    expect(screen.getByText('2026-12-09')).toBeInTheDocument()
    expect(screen.getByText('Basic tips')).toBeInTheDocument()
    expect(screen.getByText('Link medicines with meals')).toBeInTheDocument()
    expect(screen.getByText('2 refreshes left today')).toBeInTheDocument()
    expect(
      screen.getByText(/general wellness tips, not medical advice\. ask your doctor about your medicines\./i)
    ).toBeInTheDocument()
    expect(screen.getByText(/call 112/i)).toBeInTheDocument()
  })

  it('disables refresh button while in flight and displays 429 refresh limit message', async () => {
    const user = userEvent.setup()
    getToday.mockResolvedValue({ ok: true, status: 200, data: SAMPLE_COACH })

    let resolveRefresh
    refreshCoach.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRefresh = resolve
      })
    )

    renderCoach()

    const refreshBtn = await screen.findByRole('button', { name: /refresh tips/i })
    await user.click(refreshBtn)

    expect(refreshBtn).toBeDisabled()
    expect(refreshBtn).toHaveTextContent(/refreshing/i)
    expect(refreshCoach).toHaveBeenCalledTimes(1)

    resolveRefresh({
      ok: true,
      status: 200,
      message: 'Coach tips refreshed.',
      data: {
        ...SAMPLE_COACH,
        source: 'gemini',
        summary: 'Great momentum — keep your morning routine steady.',
        refreshes_left: 1,
      },
    })

    expect(await screen.findByText('Great momentum — keep your morning routine steady.')).toBeInTheDocument()
    expect(screen.getByText('AI')).toBeInTheDocument()

    // Simulate daily refresh limit (429)
    refreshCoach.mockResolvedValueOnce({
      ok: false,
      status: 429,
      error: {
        code: 'RATE_LIMIT',
        message: 'Daily refresh limit reached. Try again tomorrow.',
      },
    })

    await user.click(screen.getByRole('button', { name: /refresh tips/i }))
    await waitFor(() =>
      expect(screen.getByText('Daily refresh limit reached. Try again tomorrow.')).toBeInTheDocument()
    )
    // Keeps existing tips visible
    expect(screen.getByText('Great momentum — keep your morning routine steady.')).toBeInTheDocument()
  })

  it('renders Tamil tips verbatim and omits source badge when source field is absent', async () => {
    getToday.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        date: '2026-12-09',
        language: 'ta',
        summary: 'இந்த வாரம் உங்கள் மருந்து பழக்கம் நன்றாக உள்ளது.',
        tips: [
          {
            category: 'hydration',
            title: 'தண்ணீர் குடிக்கவும்',
            text: 'மாத்திரை எடுக்கும்போது ஒரு கிளாஸ் தண்ணீர் குடிக்கவும்.',
          },
        ],
      },
    })

    renderCoach()

    expect(
      await screen.findByText('இந்த வாரம் உங்கள் மருந்து பழக்கம் நன்றாக உள்ளது.')
    ).toBeInTheDocument()
    expect(screen.getByText('தண்ணீர் குடிக்கவும்')).toBeInTheDocument()
    expect(
      screen.getByText('மாத்திரை எடுக்கும்போது ஒரு கிளாஸ் தண்ணீர் குடிக்கவும்.')
    ).toBeInTheDocument()
    expect(screen.queryByText('Basic tips')).not.toBeInTheDocument()
    expect(screen.queryByText('AI')).not.toBeInTheDocument()
  })
})
