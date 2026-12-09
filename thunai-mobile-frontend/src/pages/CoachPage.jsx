import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GlobalStatusBanners } from '../components/AppLayout.jsx'
import Banner from '../components/Banner.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import ScreenHeader from '../components/ScreenHeader.jsx'
import { getToday, refresh as refreshCoach } from '../services/coach.js'

const CATEGORY_META = {
  routine: { label: 'Routine', badgeClass: 'bg-blue-50 text-blue-900 border-blue-200' },
  hydration: { label: 'Hydration', badgeClass: 'bg-cyan-50 text-cyan-900 border-cyan-200' },
  activity: { label: 'Activity', badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
  sleep: { label: 'Sleep', badgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-200' },
  nutrition: { label: 'Nutrition', badgeClass: 'bg-amber-50 text-amber-900 border-amber-200' },
  family: { label: 'Family', badgeClass: 'bg-rose-50 text-rose-900 border-rose-200' },
}

const DEFAULT_DISCLAIMER =
  'General wellness tips, not medical advice. Ask your doctor about your medicines.'

function CoachSkeleton() {
  return (
    <div role="status" aria-label="Loading daily wellness tips" className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 animate-pulse">
        <div className="h-4 w-32 bg-slate-200 rounded" />
        <div className="h-6 w-3/4 bg-slate-200 rounded" />
      </div>
      {[1, 2, 3].map((item) => (
        <div
          key={item}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 animate-pulse"
        >
          <div className="h-5 w-28 bg-slate-200 rounded" />
          <div className="h-5 w-2/3 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-200 rounded" />
        </div>
      ))}
    </div>
  )
}

export default function CoachPage() {
  const navigate = useNavigate()
  const [coach, setCoach] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState({ tone: 'info', message: '' })

  const mountedRef = useRef(true)
  const refreshingRef = useRef(false)

  const loadToday = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    setNotice({ tone: 'info', message: '' })

    const res = await getToday()
    if (!mountedRef.current) return

    if (res.ok) {
      setCoach(res.data || null)
      setLoadError('')
    } else {
      setLoadError(res.error?.message || 'Could not load wellness tips.')
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    loadToday()
    return () => {
      mountedRef.current = false
    }
  }, [loadToday])

  async function handleRefresh() {
    if (refreshingRef.current || loading) return
    refreshingRef.current = true
    setRefreshing(true)
    setNotice({ tone: 'info', message: '' })

    try {
      const res = await refreshCoach()
      if (!mountedRef.current) return

      if (!res.ok) {
        setNotice({
          tone: 'error',
          message: res.error?.message || 'Could not refresh wellness tips right now.',
        })
        return
      }

      if (res.data) {
        setCoach(res.data)
      }
      if (res.message && res.message !== 'Coach tips refreshed.') {
        setNotice({ tone: 'warning', message: res.message })
      } else {
        setNotice({ tone: 'success', message: 'Fresh tips loaded for today.' })
      }
    } finally {
      refreshingRef.current = false
      if (mountedRef.current) setRefreshing(false)
    }
  }

  const tips = Array.isArray(coach?.tips) ? coach.tips : []
  const isEmpty = !loading && !loadError && (!coach || (!coach.summary && tips.length === 0))
  const hasSource = Boolean(coach?.source)
  const isAiSource = coach?.source === 'gemini'
  const canRefresh = coach?.can_refresh !== false && !loading && !refreshing
  const hasRefreshesLeft = typeof coach?.refreshes_left === 'number'
  const disclaimerText = coach?.disclaimer || DEFAULT_DISCLAIMER

  return (
    <div className="min-h-screen bg-surface-muted flex flex-col">
      <ScreenHeader
        title="Coach"
        subtitle="Daily wellness tips"
        onBack={() => navigate('/more')}
      />

      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-10 pb-safe pl-safe pr-safe space-y-4">
        <GlobalStatusBanners />

        {notice.message && (
          <Banner
            tone={notice.tone}
            message={notice.message}
            actionLabel="Dismiss"
            onAction={() => setNotice({ tone: 'info', message: '' })}
          />
        )}

        {loading && <CoachSkeleton />}

        {!loading && loadError && (
          <ErrorState
            title="Could not load wellness tips"
            message={loadError}
            onRetry={loadToday}
          />
        )}

        {isEmpty && (
          <EmptyState
            title="No wellness tips yet"
            description="Check back in a moment for today's wellness guidance."
            actionLabel="Try again"
            onAction={loadToday}
          />
        )}

        {!loading && !loadError && !isEmpty && coach && (
          <>
            <Card>
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Today&apos;s Summary
                    </p>
                    {coach.date && (
                      <p className="text-sm text-slate-700 tabular-nums mt-0.5">{coach.date}</p>
                    )}
                  </div>

                  {hasSource && (
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full border text-sm font-semibold ${
                        isAiSource
                          ? 'bg-primary-50 text-primary-800 border-primary-200'
                          : 'bg-slate-100 text-slate-800 border-slate-300'
                      }`}
                    >
                      {isAiSource ? 'AI' : 'Basic tips'}
                    </span>
                  )}
                </div>

                {coach.summary && (
                  <p className="text-lg font-medium text-slate-900 leading-relaxed break-words">
                    {coach.summary}
                  </p>
                )}

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <Button
                    variant="secondary"
                    fullWidth
                    size="md"
                    loading={refreshing}
                    disabled={!canRefresh}
                    onClick={handleRefresh}
                  >
                    {refreshing ? 'Refreshing…' : 'Refresh tips'}
                  </Button>

                  {hasRefreshesLeft && (
                    <p className="text-sm text-center text-slate-600">
                      {coach.refreshes_left === 0
                        ? 'No refreshes left today.'
                        : `${coach.refreshes_left} refresh${coach.refreshes_left === 1 ? '' : 'es'} left today`}
                    </p>
                  )}
                </div>
              </div>
            </Card>

            {tips.length > 0 && (
              <ul aria-label="Wellness tips" className="space-y-3">
                {tips.map((tip, idx) => {
                  const meta = CATEGORY_META[tip?.category] || CATEGORY_META.routine
                  return (
                    <li key={`${tip?.category || 'tip'}-${idx}`}>
                      <Card>
                        <div className="space-y-2.5">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full border text-xs font-bold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          {tip?.title && (
                            <h2 className="text-lg font-bold text-slate-900 break-words">
                              {tip.title}
                            </h2>
                          )}
                          {tip?.text && (
                            <p className="text-base text-slate-800 leading-relaxed break-words">
                              {tip.text}
                            </p>
                          )}
                        </div>
                      </Card>
                    </li>
                  )
                })}
              </ul>
            )}

            <div
              role="note"
              className="elder-card p-4 rounded-2xl bg-primary-50 border border-primary-200 text-primary-900 text-sm leading-relaxed space-y-1"
            >
              <p className="font-bold">{disclaimerText}</p>
              <p>
                No medical diagnosis or medicine advice. If anything feels urgent, contact a doctor
                or call 112.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
