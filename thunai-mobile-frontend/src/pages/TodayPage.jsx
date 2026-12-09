import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import AppLayout from '../components/AppLayout.jsx'
import Banner from '../components/Banner.jsx'
import Card from '../components/Card.jsx'
import DoseCard from '../components/DoseCard.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import { getToday, takeDose, undoDose } from '../services/doses.js'
import {
  computeSummaryFromDoses,
  formatScheduleDate,
  parseIsoDate,
  sortDosesByTime,
} from '../utils/doseTime.js'

const AUTO_REFRESH_MS = 60_000
const COUNTDOWN_TICK_MS = 30_000

function TodaySkeleton() {
  return (
    <div role="status" aria-label="Loading today's schedule" className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 animate-pulse">
        <div className="h-5 w-44 bg-slate-200 rounded" />
        <div className="h-4 w-56 bg-slate-200 rounded" />
        <div className="h-3 w-full bg-slate-200 rounded-full" />
      </div>
      {[1, 2, 3].map((item) => (
        <div
          key={item}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 animate-pulse"
        >
          <div className="flex justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-6 w-40 bg-slate-200 rounded" />
              <div className="h-4 w-32 bg-slate-200 rounded" />
            </div>
            <div className="space-y-2 w-20">
              <div className="h-6 bg-slate-200 rounded" />
              <div className="h-4 bg-slate-200 rounded" />
            </div>
          </div>
          <div className="h-12 w-full bg-slate-200 rounded-2xl" />
        </div>
      ))}
    </div>
  )
}

export default function TodayPage() {
  const [schedule, setSchedule] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [busyIds, setBusyIds] = useState(() => new Set())

  const busyIdsRef = useRef(new Set())
  const mountedRef = useRef(true)
  const scheduleRef = useRef(null)

  useEffect(() => {
    scheduleRef.current = schedule
  }, [schedule])

  const fetchSchedule = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      if (scheduleRef.current) setRefreshing(true)
      else setLoading(true)
    }

    const res = await getToday()
    if (!mountedRef.current) return

    if (res.ok && res.data) {
      const doses = Array.isArray(res.data.doses) ? res.data.doses : []
      const computedSummary = computeSummaryFromDoses(doses)
      const summary = {
        total: res.data.summary?.total ?? computedSummary.total,
        taken: res.data.summary?.taken ?? computedSummary.taken,
        pending: res.data.summary?.pending ?? computedSummary.pending,
        missed: res.data.summary?.missed ?? computedSummary.missed,
      }

      const serverDate = parseIsoDate(res.data.server_time)
      if (serverDate) {
        setServerTimeOffsetMs(Date.now() - serverDate.getTime())
      }

      setSchedule({
        date: res.data.date || '',
        timezone: res.data.timezone || '',
        server_time: res.data.server_time || '',
        summary,
        doses,
      })
      setLoadError('')
      setNowMs(Date.now())
    } else if (!scheduleRef.current) {
      setLoadError(res.error?.message || "Could not load today's schedule.")
    } else if (!silent) {
      setActionError(res.error?.message || 'Unable to refresh right now.')
    }

    setLoading(false)
    setRefreshing(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    fetchSchedule()

    const refetchTimer = setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        fetchSchedule({ silent: true })
      }
    }, AUTO_REFRESH_MS)

    const countdownTimer = setInterval(() => {
      setNowMs(Date.now())
    }, COUNTDOWN_TICK_MS)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchSchedule({ silent: true })
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    let appStateHandle = null
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          fetchSchedule({ silent: true })
        }
      })
        .then((handle) => {
          if (!mountedRef.current) handle.remove()
          else appStateHandle = handle
        })
        .catch(() => {})
    }

    return () => {
      mountedRef.current = false
      clearInterval(refetchTimer)
      clearInterval(countdownTimer)
      document.removeEventListener('visibilitychange', handleVisibility)
      if (appStateHandle) appStateHandle.remove()
    }
  }, [fetchSchedule])

  const markBusy = useCallback((doseId, isBusy) => {
    if (isBusy) {
      busyIdsRef.current.add(doseId)
    } else {
      busyIdsRef.current.delete(doseId)
    }
    setBusyIds(new Set(busyIdsRef.current))
  }, [])

  const applyOptimisticDoseUpdate = useCallback((doseId, updater) => {
    setSchedule((prev) => {
      if (!prev) return prev
      const nextDoses = prev.doses.map((d) => (d.id === doseId ? updater(d) : d))
      return {
        ...prev,
        doses: nextDoses,
        summary: computeSummaryFromDoses(nextDoses),
      }
    })
  }, [])

  const handleTake = useCallback(
    async (doseId) => {
      if (!doseId || busyIdsRef.current.has(doseId)) return
      const snapshot = scheduleRef.current
      if (!snapshot) return

      setActionError('')
      markBusy(doseId, true)

      const nowIso = new Date(Date.now() - serverTimeOffsetMs).toISOString()
      applyOptimisticDoseUpdate(doseId, (dose) => ({
        ...dose,
        status: 'taken',
        taken_at: nowIso,
        was_late: dose.status === 'missed',
      }))

      const res = await takeDose(doseId)
      if (!mountedRef.current) return

      if (res.ok && res.data) {
        applyOptimisticDoseUpdate(doseId, (dose) => ({ ...dose, ...res.data }))
      } else {
        setSchedule(snapshot)
        setActionError(res.error?.message || 'Could not mark dose as taken. Please try again.')
      }

      markBusy(doseId, false)
    },
    [applyOptimisticDoseUpdate, markBusy, serverTimeOffsetMs]
  )

  const handleUndo = useCallback(
    async (doseId) => {
      if (!doseId || busyIdsRef.current.has(doseId)) return
      const snapshot = scheduleRef.current
      if (!snapshot) return

      setActionError('')
      markBusy(doseId, true)

      applyOptimisticDoseUpdate(doseId, (dose) => ({
        ...dose,
        status: 'pending',
        taken_at: null,
        was_late: false,
      }))

      const res = await undoDose(doseId)
      if (!mountedRef.current) return

      if (res.ok && res.data) {
        applyOptimisticDoseUpdate(doseId, (dose) => ({ ...dose, ...res.data }))
      } else {
        setSchedule(snapshot)
        setActionError(res.error?.message || 'Could not undo this dose. Please try again.')
      }

      markBusy(doseId, false)
    },
    [applyOptimisticDoseUpdate, markBusy]
  )

  const sortedDoses = useMemo(
    () => sortDosesByTime(schedule?.doses || []),
    [schedule?.doses]
  )

  const summary = schedule?.summary || { total: 0, taken: 0, pending: 0, missed: 0 }
  const resolvedCount = (summary.taken || 0) + (summary.missed || 0)
  const progressPercent =
    summary.total > 0 ? Math.min(100, Math.round(((summary.taken || 0) / summary.total) * 100)) : 0

  const dateLabel = schedule
    ? formatScheduleDate(schedule.date, schedule.server_time)
    : formatScheduleDate('', '')

  const refreshButton = (
    <button
      type="button"
      onClick={() => fetchSchedule({ silent: false })}
      disabled={loading || refreshing}
      aria-label="Refresh today's schedule"
      className="min-w-[48px] min-h-[48px] px-3 flex items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-white active:bg-primary-800 disabled:opacity-60"
    >
      <svg
        className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 4v5h5M20 20v-5h-5M5.6 15A8 8 0 0019 12M18.4 9A8 8 0 005 12"
        />
      </svg>
      <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
    </button>
  )

  return (
    <AppLayout title="Today" subtitle={dateLabel} headerRight={refreshButton}>
      {actionError && (
        <Banner
          tone="error"
          message={actionError}
          actionLabel="Dismiss"
          onAction={() => setActionError('')}
        />
      )}

      {loading && <TodaySkeleton />}

      {!loading && loadError && (
        <ErrorState
          title="Could not load today's schedule"
          message={loadError}
          onRetry={() => fetchSchedule({ silent: false })}
        />
      )}

      {!loading && !loadError && schedule && (
        <>
          <Card>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wide text-slate-600">
                    {dateLabel}
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-0.5">
                    {summary.taken} / {resolvedCount} resolved taken
                  </p>
                </div>
                <p className="text-sm font-medium text-slate-600">
                  {summary.total} scheduled today
                </p>
              </div>

              <div
                role="progressbar"
                aria-label="Daily dose progress"
                aria-valuemin={0}
                aria-valuemax={summary.total || 0}
                aria-valuenow={summary.taken || 0}
                className="h-3 w-full rounded-full bg-slate-100 overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-primary-700 transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="rounded-xl bg-status-taken-bg text-status-taken-text px-2 py-2">
                  <p className="text-lg font-bold leading-tight">{summary.taken}</p>
                  <p className="text-xs font-semibold">Taken</p>
                </div>
                <div className="rounded-xl bg-status-pending-bg text-status-pending-text px-2 py-2">
                  <p className="text-lg font-bold leading-tight">{summary.pending}</p>
                  <p className="text-xs font-semibold">Pending</p>
                </div>
                <div className="rounded-xl bg-status-missed-bg text-status-missed-text px-2 py-2">
                  <p className="text-lg font-bold leading-tight">{summary.missed}</p>
                  <p className="text-xs font-semibold">Missed</p>
                </div>
              </div>
            </div>
          </Card>

          {sortedDoses.length === 0 ? (
            <EmptyState
              title="No medicines scheduled today"
              description="Add your medicines and daily times in the Medicines tab to track them here."
              actionLabel="Go to Medicines"
              actionTo="/medicines"
            />
          ) : (
            <section aria-label="Scheduled doses" className="space-y-3">
              <ul className="space-y-3">
                {sortedDoses.map((dose) => (
                  <li key={dose.id}>
                    <DoseCard
                      dose={dose}
                      serverTimeOffsetMs={serverTimeOffsetMs}
                      nowMs={nowMs}
                      isBusy={busyIds.has(dose.id)}
                      onTake={handleTake}
                      onUndo={handleUndo}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </AppLayout>
  )
}
