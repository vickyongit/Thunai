import React, { useState, useEffect, useCallback } from 'react'
import { getToday, refresh as refreshCoach } from '../services/coachService.js'

const CATEGORY_META = {
  routine: { icon: '⏰', label: 'Routine', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  hydration: { icon: '💧', label: 'Hydration', badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  activity: { icon: '🚶', label: 'Activity', badgeClass: 'bg-green-50 text-green-800 border-green-200' },
  sleep: { icon: '😴', label: 'Sleep', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  nutrition: { icon: '🥗', label: 'Nutrition', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  family: { icon: '👨‍👩‍👧', label: 'Family', badgeClass: 'bg-pink-50 text-pink-800 border-pink-200' },
}

const DEFAULT_DISCLAIMER =
  'General wellness tips, not medical advice. Ask your doctor about your medicines.'

function formatCoachDate(dateStr) {
  if (!dateStr) return ''
  try {
    const [y, m, d] = dateStr.split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

function CoachSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading daily coach tips">
      <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-3">
        <div className="h-4 w-32 bg-gray-200 rounded" />
        <div className="h-6 w-3/4 bg-gray-200 rounded" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
            <div className="h-5 w-1/2 bg-gray-200 rounded" />
            <div className="h-4 w-full bg-gray-200 rounded" />
            <div className="h-4 w-5/6 bg-gray-200 rounded" />
          </div>
        ))}
      </div>
    </div>
  )
}

function CoachPage() {
  const [coach, setCoach] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  const loadToday = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getToday()
      setCoach(res.data || null)
    } catch (err) {
      setError(err.message || 'Could not load wellness tips.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadToday()
  }, [loadToday])

  async function handleRefresh() {
    if (refreshing || loading) return
    setRefreshing(true)
    setNotice(null)
    try {
      const res = await refreshCoach()
      setCoach(res.data || null)
      if (res.message && res.message !== 'Coach tips refreshed.') {
        setNotice({ type: 'info', text: res.message })
      } else {
        setNotice({ type: 'success', text: 'Fresh tips loaded for today.' })
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.message || 'Could not refresh tips right now.',
      })
    } finally {
      setRefreshing(false)
    }
  }

  const isAi = coach?.source === 'gemini'
  const disclaimerText = coach?.disclaimer || DEFAULT_DISCLAIMER
  const refreshesLeft = coach?.refreshes_left ?? 0
  const canRefresh = Boolean(coach?.can_refresh) && !loading && !refreshing

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Daily Wellness Coach</h1>
          {coach?.date && (
            <p className="text-sm text-gray-600 mt-1">{formatCoachDate(coach.date)}</p>
          )}
        </div>

        {coach && (
          <div className="flex flex-col items-end gap-1">
            <button
              onClick={handleRefresh}
              disabled={!canRefresh}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 disabled:text-gray-600 text-white text-sm font-semibold rounded-lg transition"
            >
              {refreshing ? 'Refreshing…' : 'Refresh tips'}
            </button>
            <span className="text-xs text-gray-600">
              {refreshesLeft} refresh{refreshesLeft === 1 ? '' : 'es'} left today
            </span>
          </div>
        )}
      </div>

      {/* Refresh notice / 429 limit message */}
      {notice && (
        <div
          role="status"
          className={`p-4 rounded-xl text-sm border flex items-center justify-between gap-3 ${
            notice.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : notice.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-xs underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && <CoachSkeleton />}

      {/* Error state */}
      {!loading && error && (
        <div className="p-5 bg-red-50 border border-red-200 rounded-2xl text-red-800 text-sm flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            onClick={loadToday}
            className="px-4 py-2 bg-white border border-red-300 rounded-lg text-red-700 font-semibold hover:bg-red-50 transition shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Content */}
      {!loading && !error && coach && (
        <>
          {/* Summary card */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">
                Today&apos;s Summary
              </span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                  isAi
                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                    : 'bg-gray-100 text-gray-700 border-gray-200'
                }`}
              >
                {isAi ? 'AI' : 'Basic tips'}
              </span>
            </div>
            <p className="text-base sm:text-lg font-medium text-gray-900 leading-relaxed">
              {coach.summary}
            </p>
          </div>

          {/* Tip cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(coach.tips || []).map((tip, index) => {
              const meta = CATEGORY_META[tip.category] || CATEGORY_META.routine
              return (
                <div
                  key={`${tip.category}-${index}`}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xl" aria-hidden="true">{meta.icon}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-gray-900">{tip.title}</h2>
                  <p className="text-sm text-gray-700 leading-relaxed">{tip.text}</p>
                </div>
              )
            })}
          </div>

          {/* Safety disclaimer */}
          <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 text-xs sm:text-sm font-medium">
            {disclaimerText}
          </div>
        </>
      )}
    </div>
  )
}

export default CoachPage
