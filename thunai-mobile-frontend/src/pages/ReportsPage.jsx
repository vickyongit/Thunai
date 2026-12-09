import React, { useCallback, useEffect, useRef, useState } from 'react'
import AppLayout from '../components/AppLayout.jsx'
import Banner from '../components/Banner.jsx'
import Card from '../components/Card.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import {
  AdherenceRingSvg,
  DailyStackedBarSvg,
  HorizontalMetricBarsSvg,
} from '../components/ReportCharts.jsx'
import { getSummary } from '../services/reports.js'

const DAY_RANGES = [7, 14, 30]

function ReportsSkeleton() {
  return (
    <div role="status" aria-label="Loading adherence report" className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col items-center gap-3 animate-pulse">
        <div className="w-36 h-36 rounded-full bg-slate-200" />
        <div className="h-5 w-32 bg-slate-200 rounded" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 animate-pulse"
          >
            <div className="h-7 w-14 bg-slate-200 rounded mx-auto" />
            <div className="h-4 w-20 bg-slate-200 rounded mx-auto" />
          </div>
        ))}
      </div>
    </div>
  )
}

function formatDeltaText(delta) {
  if (delta === null || delta === undefined) return ''
  const sign = delta > 0 ? '+' : ''
  return `${sign}${delta} percentage point${Math.abs(delta) === 1 ? '' : 's'} vs previous period`
}

export default function ReportsPage() {
  const [days, setDays] = useState(7)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [bannerError, setBannerError] = useState('')
  const [showTable, setShowTable] = useState(false)
  const [showHelp, setShowHelp] = useState(false)

  const mountedRef = useRef(true)
  const reqIdRef = useRef(0)
  const reportRef = useRef(null)

  useEffect(() => {
    reportRef.current = report
  }, [report])

  const fetchSummary = useCallback(async (selectedDays, { isManualRefresh = false } = {}) => {
    const myId = ++reqIdRef.current
    setBannerError('')

    if (isManualRefresh && reportRef.current) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setLoadError('')
    }

    const res = await getSummary(selectedDays)
    if (!mountedRef.current || reqIdRef.current !== myId) return

    if (res.ok && res.data) {
      setReport(res.data)
      setLoadError('')
    } else if (isManualRefresh && reportRef.current) {
      setBannerError(res.error?.message || 'Could not refresh adherence report.')
    } else {
      setLoadError(res.error?.message || 'Could not load adherence report.')
    }

    setLoading(false)
    setRefreshing(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    fetchSummary(days)
    return () => {
      mountedRef.current = false
    }
  }, [days, fetchSummary])

  const refreshButton = (
    <button
      type="button"
      onClick={() => fetchSummary(days, { isManualRefresh: true })}
      disabled={loading || refreshing}
      aria-label="Refresh adherence report"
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

  const totals = report?.totals || null
  const noHistory =
    report &&
    ((totals && totals.scheduled === 0) ||
      (!totals && (!Array.isArray(report.daily) || report.daily.length === 0)))
  const deltaPoints = report?.previous?.delta_points

  return (
    <AppLayout title="Reports" subtitle="Adherence summary" headerRight={refreshButton}>
      {bannerError && (
        <Banner
          tone="error"
          message={bannerError}
          actionLabel="Dismiss"
          onAction={() => setBannerError('')}
        />
      )}

      {/* Range selector (text + icon, never color alone) */}
      <Card>
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-base font-bold text-slate-900">Report period</span>
            {report?.range?.start && report?.range?.end && (
              <span className="text-sm text-slate-700 tabular-nums">
                {report.range.start} – {report.range.end}
              </span>
            )}
          </div>

          <div
            role="group"
            aria-label="Select date range"
            className="grid grid-cols-3 gap-2"
          >
            {DAY_RANGES.map((d) => {
              const active = days === d
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  aria-pressed={active}
                  className={`min-h-[48px] px-2 py-2.5 rounded-2xl border-2 text-base font-bold transition-colors flex flex-col items-center justify-center leading-tight ${
                    active
                      ? 'bg-primary-700 border-primary-800 text-white shadow-sm'
                      : 'bg-slate-50 border-slate-300 text-slate-900 active:bg-slate-100'
                  }`}
                >
                  <span>{active ? `✓ ${d} days` : `${d} days`}</span>
                  {active && <span className="text-xs font-semibold">Selected</span>}
                </button>
              )
            })}
          </div>
        </div>
      </Card>

      {loading && <ReportsSkeleton />}

      {!loading && loadError && (
        <ErrorState
          title="Could not load adherence report"
          message={loadError}
          onRetry={() => fetchSummary(days)}
        />
      )}

      {!loading && !loadError && noHistory && (
        <EmptyState
          title="No history yet"
          description="Your adherence report appears once your medicines are scheduled."
          actionLabel="Go to Medicines"
          actionTo="/medicines"
        />
      )}

      {!loading && !loadError && report && !noHistory && (
        <>
          <Card>
            <div className="space-y-5">
              <AdherenceRingSvg pct={totals?.adherence_percent ?? null} />

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-status-taken-bg border border-status-taken-border p-4 text-center">
                  <p className="text-2xl font-bold text-status-taken-text tabular-nums">
                    {totals?.taken ?? 0}
                  </p>
                  <p className="text-sm font-semibold text-status-taken-text">Taken</p>
                </div>

                <div className="rounded-2xl bg-status-missed-bg border border-status-missed-border p-4 text-center">
                  <p className="text-2xl font-bold text-status-missed-text tabular-nums">
                    {totals?.missed ?? 0}
                  </p>
                  <p className="text-sm font-semibold text-status-missed-text">Missed</p>
                </div>

                <div className="rounded-2xl bg-slate-100 border border-slate-300 p-4 text-center">
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {totals?.late ?? 0}
                  </p>
                  <p className="text-sm font-semibold text-slate-700">Taken late</p>
                </div>

                <div className="rounded-2xl bg-primary-50 border border-primary-200 p-4 text-center">
                  <p className="text-2xl font-bold text-primary-800 tabular-nums">
                    {report.streak_days !== null && report.streak_days !== undefined
                      ? `${report.streak_days}d`
                      : '—'}
                  </p>
                  <p className="text-sm font-semibold text-primary-800">Streak</p>
                </div>
              </div>

              <div className="space-y-1 text-center pt-1">
                <p className="text-base text-slate-800">
                  On-time:{' '}
                  <span className="font-bold">
                    {totals?.on_time_percent !== null && totals?.on_time_percent !== undefined
                      ? `${totals.on_time_percent}%`
                      : 'No data yet'}
                  </span>
                </p>

                {typeof totals?.pending === 'number' && totals.pending > 0 && (
                  <p className="text-sm text-slate-600">
                    Pending / upcoming: {totals.pending}
                  </p>
                )}

                {deltaPoints !== null && deltaPoints !== undefined && (
                  <p
                    className={`text-sm font-bold ${
                      deltaPoints >= 0 ? 'text-status-taken-text' : 'text-status-missed-text'
                    }`}
                  >
                    {deltaPoints >= 0 ? '↑ ' : '↓ '}
                    {formatDeltaText(deltaPoints)}
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">Daily Doses</h2>
                <button
                  type="button"
                  onClick={() => setShowTable((prev) => !prev)}
                  aria-pressed={showTable}
                  className="min-h-[48px] px-3 rounded-xl border border-slate-300 bg-slate-50 text-sm font-bold text-primary-800 active:bg-slate-200"
                >
                  {showTable ? 'View as chart' : 'View as table'}
                </button>
              </div>

              {Array.isArray(report.daily) && report.daily.length > 0 ? (
                <DailyStackedBarSvg daily={report.daily} showTable={showTable} />
              ) : (
                <p className="text-base text-slate-600">No daily data yet.</p>
              )}
            </div>
          </Card>

          {Array.isArray(report.by_medicine) && report.by_medicine.length > 0 && (
            <Card title="By Medicine">
              <HorizontalMetricBarsSvg items={report.by_medicine} type="medicine" />
            </Card>
          )}

          {Array.isArray(report.by_time_of_day) && report.by_time_of_day.length > 0 && (
            <Card title="By Time of Day">
              <HorizontalMetricBarsSvg items={report.by_time_of_day} type="time_of_day" />
            </Card>
          )}

          {Array.isArray(report.recent_missed) && report.recent_missed.length > 0 && (
            <Card title="Recently Missed">
              <ul className="divide-y divide-slate-200">
                {report.recent_missed.map((item, idx) => (
                  <li
                    key={`${item?.date || ''}-${item?.time || ''}-${idx}`}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <span className="text-base font-semibold text-slate-900 break-words">
                      {item?.medicine_name || 'Medicine'}
                    </span>
                    <span className="text-sm text-slate-700 tabular-nums shrink-0">
                      {item?.date || '—'} · {item?.time || '—'}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="bg-slate-50">
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              aria-expanded={showHelp}
              className="w-full min-h-[48px] flex items-center justify-between gap-2 text-left text-base font-bold text-slate-900"
            >
              <span>How is this calculated?</span>
              <span aria-hidden="true">{showHelp ? '▲' : '▼'}</span>
            </button>

            {showHelp && (
              <div className="pt-3 space-y-2 text-sm text-slate-700 leading-relaxed">
                <p>
                  <strong>Adherence %:</strong> Taken ÷ (Taken + Missed) × 100. Pending doses are
                  excluded.
                </p>
                <p>
                  <strong>On-time %:</strong> Taken on time ÷ (Taken + Missed) × 100.
                </p>
                <p>
                  <strong>Streak:</strong> Consecutive days counting back with at least 1 resolved
                  dose and 0 missed doses. Days without resolved doses do not break the streak.
                </p>
                <p>
                  <strong>No data yet:</strong> Shown when there are zero resolved doses in the
                  period (never shown as 0%).
                </p>
              </div>
            )}
          </Card>
        </>
      )}
    </AppLayout>
  )
}
