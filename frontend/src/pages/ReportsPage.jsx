/**
 * ReportsPage.jsx — Adherence Reports (Step 8)
 *
 * Charts built with plain SVG/CSS — no new npm packages.
 * Uses reportService.getSummary(days).
 *
 * Definitions shown in the UI:
 *  - Adherence % = taken / (taken + missed) × 100
 *  - On-time %   = taken with was_late=false / (taken + missed) × 100
 *  - Streak      = consecutive days (back from today) with ≥1 resolved dose and 0 missed
 *  - Pending doses are NOT counted in adherence (they are upcoming)
 */

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { getSummary } from '../services/reportService.js'
import LoadingSpinner from '../components/LoadingSpinner.jsx'

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

function adherenceColor(pct) {
  if (pct === null || pct === undefined) return '#9ca3af'  // gray
  if (pct >= 90) return '#22c55e'   // green
  if (pct >= 70) return '#eab308'   // yellow
  return '#ef4444'                   // red
}

function adherenceMessage(pct) {
  if (pct === null || pct === undefined) return 'No data yet'
  if (pct >= 90) return 'Great job! 🎉'
  if (pct >= 70) return 'Good, but can improve'
  return 'Needs attention'
}

function adherenceTextColor(pct) {
  if (pct === null || pct === undefined) return 'text-gray-500'
  if (pct >= 90) return 'text-green-600'
  if (pct >= 70) return 'text-yellow-600'
  return 'text-red-600'
}

function formatDelta(delta) {
  if (delta === null || delta === undefined) return null
  const sign = delta >= 0 ? '+' : ''
  return `${sign}${delta} pts vs previous period`
}

const BUCKET_LABELS = {
  morning: '🌅 Morning (5–11)',
  afternoon: '☀️ Afternoon (12–16)',
  evening: '🌆 Evening (17–20)',
  night: '🌙 Night (21–4)',
}

// ── Adherence Ring ────────────────────────────────────────────────────────────

function AdherenceRing({ pct }) {
  const r = 54
  const circumference = 2 * Math.PI * r
  const filled = pct !== null && pct !== undefined ? (pct / 100) * circumference : 0
  const color = adherenceColor(pct)
  const label = pct !== null && pct !== undefined ? `${pct}%` : '—'
  const msg = adherenceMessage(pct)
  const textColor = adherenceTextColor(pct)
  const summary = `Adherence ring: ${label}. ${msg}`

  return (
    <div className="flex flex-col items-center gap-3" role="img" aria-label={summary}>
      <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
        {/* Track */}
        <circle cx="70" cy="70" r={r} fill="none" stroke="#e5e7eb" strokeWidth="14" />
        {/* Fill */}
        <circle
          cx="70" cy="70" r={r} fill="none"
          stroke={color} strokeWidth="14"
          strokeDasharray={`${filled} ${circumference - filled}`}
          strokeLinecap="round"
          transform="rotate(-90 70 70)"
          style={{ transition: 'stroke-dasharray 0.6s ease' }}
        />
        {/* Label */}
        <text x="70" y="68" textAnchor="middle" dominantBaseline="middle"
          fontSize="22" fontWeight="700" fill={color}>{label}</text>
        <text x="70" y="88" textAnchor="middle" fontSize="10" fill="#6b7280">adherence</text>
      </svg>
      <p className={`text-sm font-semibold ${textColor}`}>{msg}</p>
    </div>
  )
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, colorClass = 'text-gray-800' }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col items-center gap-1 shadow-sm">
      <span className={`text-2xl font-bold ${colorClass}`}>{value ?? '—'}</span>
      <span className="text-xs text-gray-500 font-medium uppercase tracking-wide">{label}</span>
      {sub && <span className="text-xs text-gray-400 text-center">{sub}</span>}
    </div>
  )
}

// ── Daily Bar Chart ───────────────────────────────────────────────────────────

function DailyChart({ daily, showTable }) {
  const [tooltip, setTooltip] = useState(null)
  const maxTotal = Math.max(1, ...daily.map(d => d.taken + d.missed + d.pending))

  if (showTable) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse" aria-label="Daily dose history table">
          <thead>
            <tr className="bg-gray-50">
              <th className="text-left px-3 py-2 text-gray-600 font-medium border-b">Date</th>
              <th className="text-left px-3 py-2 text-gray-600 font-medium border-b">Day</th>
              <th className="px-3 py-2 text-green-600 font-medium border-b">Taken</th>
              <th className="px-3 py-2 text-red-500 font-medium border-b">Missed</th>
              <th className="px-3 py-2 text-yellow-500 font-medium border-b">Pending</th>
              <th className="px-3 py-2 text-gray-600 font-medium border-b">Adherence</th>
            </tr>
          </thead>
          <tbody>
            {daily.map(d => (
              <tr key={d.date} className="border-b hover:bg-gray-50">
                <td className="px-3 py-2 text-gray-700">{fmtDate(d.date)}</td>
                <td className="px-3 py-2 text-gray-500">{d.weekday}</td>
                <td className="px-3 py-2 text-center text-green-600 font-medium">{d.taken}</td>
                <td className="px-3 py-2 text-center text-red-500 font-medium">{d.missed}</td>
                <td className="px-3 py-2 text-center text-yellow-500 font-medium">{d.pending}</td>
                <td className="px-3 py-2 text-center text-gray-700">
                  {d.adherence_percent !== null ? `${d.adherence_percent}%` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  const summary = `Bar chart: ${daily.length} days. ${daily.filter(d => d.missed > 0).length} days with missed doses.`

  return (
    <div
      className="overflow-x-auto pb-2"
      role="img"
      aria-label={summary}
    >
      <div className="flex gap-1 items-end" style={{ minWidth: `${daily.length * 36}px`, height: '120px' }}>
        {daily.map(d => {
          const total = d.taken + d.missed + d.pending
          const takenH = total > 0 ? (d.taken / maxTotal) * 100 : 0
          const missedH = total > 0 ? (d.missed / maxTotal) * 100 : 0
          const pendingH = total > 0 ? (d.pending / maxTotal) * 100 : 0

          return (
            <div
              key={d.date}
              className="flex flex-col items-center gap-0.5 cursor-pointer flex-shrink-0"
              style={{ width: '32px' }}
              onMouseEnter={() => setTooltip(d)}
              onMouseLeave={() => setTooltip(null)}
              onClick={() => setTooltip(tooltip?.date === d.date ? null : d)}
              role="button"
              aria-label={`${d.date}: ${d.taken} taken, ${d.missed} missed, ${d.pending} pending`}
            >
              {/* Bars */}
              <div className="flex flex-col-reverse w-full" style={{ height: '100px' }}>
                {total === 0 ? (
                  <div className="w-full bg-gray-100 rounded-sm" style={{ height: '4px' }} />
                ) : (
                  <>
                    {pendingH > 0 && (
                      <div className="w-full bg-yellow-300 rounded-t-sm"
                        style={{ height: `${pendingH}%`, transition: 'height 0.3s' }} />
                    )}
                    {missedH > 0 && (
                      <div className="w-full bg-red-400"
                        style={{ height: `${missedH}%`, transition: 'height 0.3s' }} />
                    )}
                    {takenH > 0 && (
                      <div className="w-full bg-green-500 rounded-b-sm"
                        style={{ height: `${takenH}%`, transition: 'height 0.3s' }} />
                    )}
                  </>
                )}
              </div>
              {/* Weekday label */}
              <span className="text-[9px] text-gray-400 leading-none">{d.weekday}</span>
            </div>
          )
        })}
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div className="mt-2 p-3 bg-gray-800 text-white rounded-lg text-xs shadow-lg inline-block">
          <p className="font-semibold">{fmtDate(tooltip.date)} ({tooltip.weekday})</p>
          <p className="mt-1">✅ Taken: {tooltip.taken} · ❌ Missed: {tooltip.missed} · ⏳ Pending: {tooltip.pending}</p>
          <p>Adherence: {tooltip.adherence_percent !== null ? `${tooltip.adherence_percent}%` : 'No data'}</p>
        </div>
      )}

      {/* Legend */}
      <div className="flex gap-4 mt-3 text-xs text-gray-500">
        <span className="flex items-center gap-1"><span className="w-3 h-3 bg-green-500 rounded-sm inline-block" />Taken</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 bg-red-400 rounded-sm inline-block" />Missed</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 bg-yellow-300 rounded-sm inline-block" />Pending</span>
      </div>
    </div>
  )
}

// ── Medicine List ─────────────────────────────────────────────────────────────

function MedicineList({ byMedicine }) {
  if (!byMedicine.length) return <p className="text-sm text-gray-400">No medicine data.</p>
  const maxResolved = Math.max(1, ...byMedicine.map(m => m.taken + m.missed))

  return (
    <div className="space-y-3" role="list" aria-label="Adherence by medicine">
      {byMedicine.map(m => {
        const resolved = m.taken + m.missed
        const barW = resolved > 0 ? (m.taken / maxResolved) * 100 : 0
        const color = adherenceColor(m.adherence_percent)
        return (
          <div key={m.medicine_id} role="listitem">
            <div className="flex justify-between text-sm mb-1">
              <span className="font-medium text-gray-800 truncate max-w-[60%]">{m.name}</span>
              <span className="text-gray-500 text-xs">
                {m.taken}✓ {m.missed}✗ {m.pending}⏳
                {' — '}
                <span style={{ color }} className="font-semibold">
                  {m.adherence_percent !== null ? `${m.adherence_percent}%` : 'No data'}
                </span>
              </span>
            </div>
            <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${barW}%`, backgroundColor: color }}
                role="progressbar"
                aria-valuenow={m.adherence_percent ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${m.name}: ${m.adherence_percent ?? 'no data'}% adherence`}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Time of Day Bars ──────────────────────────────────────────────────────────

function TimeOfDayBars({ byTimeOfDay }) {
  const maxResolved = Math.max(1, ...byTimeOfDay.map(b => b.taken + b.missed))
  return (
    <div className="space-y-3" role="list" aria-label="Adherence by time of day">
      {byTimeOfDay.map(b => {
        const resolved = b.taken + b.missed
        const barW = resolved > 0 ? (b.taken / maxResolved) * 100 : 0
        const color = adherenceColor(b.adherence_percent)
        return (
          <div key={b.bucket} role="listitem">
            <div className="flex justify-between text-sm mb-1">
              <span className="text-gray-700">{BUCKET_LABELS[b.bucket] || b.bucket}</span>
              <span className="text-gray-500 text-xs">
                {b.taken}✓ {b.missed}✗ — <span style={{ color }} className="font-semibold">
                  {b.adherence_percent !== null ? `${b.adherence_percent}%` : 'No data'}
                </span>
              </span>
            </div>
            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${barW}%`, backgroundColor: color }}
                role="progressbar"
                aria-valuenow={b.adherence_percent ?? 0}
                aria-valuemin={0} aria-valuemax={100}
                aria-label={`${b.bucket}: ${b.adherence_percent ?? 'no data'}% adherence`}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Expandable Definitions ────────────────────────────────────────────────────

function HowCalculated() {
  const [open, setOpen] = useState(false)
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex justify-between items-center px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
        aria-expanded={open}
      >
        <span>📐 How is this calculated?</span>
        <span>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="px-4 pb-4 text-xs text-gray-600 space-y-2">
          <p><strong>Adherence %</strong> = taken ÷ (taken + missed) × 100. Pending doses (upcoming) are excluded.</p>
          <p><strong>On-time %</strong> = taken on time ÷ (taken + missed) × 100. A dose taken late after being marked missed still counts as taken.</p>
          <p><strong>Streak</strong>: consecutive days counting back from today with at least one resolved dose and zero missed. Days with no resolved doses are skipped (they don't break the streak). The first day with any missed dose ends the count.</p>
          <p><strong>No data yet</strong>: shown when there are zero resolved doses in the period (adherence is never shown as 0%).</p>
          <p><strong>Time buckets</strong>: Morning 05:00–11:59 · Afternoon 12:00–16:59 · Evening 17:00–20:59 · Night 21:00–04:59.</p>
          <p><strong>History is permanent</strong>: logs from paused or removed medicines still appear; names come from the original medicine data.</p>
        </div>
      )}
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

function ReportsPage() {
  const [days, setDays] = useState(7)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showTable, setShowTable] = useState(false)
  const reqIdRef = useRef(0)

  const fetchReport = useCallback(async (d) => {
    const myId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await getSummary(d)
      if (reqIdRef.current !== myId) return  // stale response — ignore
      setData(res.data)
    } catch (err) {
      if (reqIdRef.current !== myId) return
      setError(err.message || 'Failed to load report.')
    } finally {
      if (reqIdRef.current === myId) setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchReport(days)
  }, [days, fetchReport])

  const totals = data?.totals
  const noLogs = data && totals?.scheduled === 0
  const delta = data?.previous?.delta_points

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Adherence Report</h1>
          {data?.range && (
            <p className="text-sm text-gray-500 mt-0.5">
              {fmtDate(data.range.start)} – {fmtDate(data.range.end)} · {data.range.timezone}
            </p>
          )}
        </div>
        {/* Range toggle */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl" role="group" aria-label="Select date range">
          {[7, 14, 30].map(d => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition ${
                days === d
                  ? 'bg-white text-primary-700 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
              aria-pressed={days === d}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 flex justify-center">
          <LoadingSpinner size="lg" />
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
          <p className="text-red-700 font-medium text-sm">⚠️ {error}</p>
          <button
            onClick={() => fetchReport(days)}
            className="mt-3 text-sm font-medium text-primary-600 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && noLogs && (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-gray-400">
          <div className="text-4xl mb-3">📊</div>
          <p className="text-sm font-medium text-gray-500">No history yet.</p>
          <p className="text-xs text-gray-400 mt-1">
            It appears after your first medicines are scheduled.
          </p>
          <Link to="/medicines" className="inline-block mt-3 text-sm text-primary-600 hover:underline">
            Add a medicine →
          </Link>
        </div>
      )}

      {/* Report content */}
      {!loading && !error && data && !noLogs && (
        <>
          {/* Adherence ring + stat cards */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row gap-6 items-center">
              <AdherenceRing pct={totals?.adherence_percent} />
              <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
                <StatCard
                  label="Taken" value={totals?.taken}
                  colorClass="text-green-600"
                />
                <StatCard
                  label="Missed" value={totals?.missed}
                  colorClass="text-red-500"
                />
                <StatCard
                  label="Late" value={totals?.late}
                  colorClass="text-orange-500"
                />
                <StatCard
                  label="Streak"
                  value={data.streak_days !== null ? `${data.streak_days}d` : '—'}
                  colorClass="text-blue-600"
                />
              </div>
            </div>

            {/* Delta comparison */}
            {delta !== null && delta !== undefined && (
              <p className={`mt-4 text-sm font-medium text-center ${delta >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                {delta >= 0 ? '↑' : '↓'} {formatDelta(delta)}
              </p>
            )}

            {/* On-time % */}
            {totals?.on_time_percent !== null && totals?.on_time_percent !== undefined && (
              <p className="mt-2 text-xs text-center text-gray-500">
                On-time: <span className="font-semibold text-gray-700">{totals.on_time_percent}%</span>
              </p>
            )}
          </div>

          {/* Daily chart */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-800">Daily Doses</h2>
              <button
                onClick={() => setShowTable(t => !t)}
                className="text-xs text-primary-600 hover:underline font-medium"
                aria-pressed={showTable}
              >
                {showTable ? 'View as chart' : 'View as table'}
              </button>
            </div>
            {data.daily?.length > 0
              ? <DailyChart daily={data.daily} showTable={showTable} />
              : <p className="text-sm text-gray-400">No daily data.</p>
            }
          </div>

          {/* By medicine */}
          {data.by_medicine?.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
              <h2 className="font-semibold text-gray-800 mb-4">By Medicine</h2>
              <MedicineList byMedicine={data.by_medicine} />
            </div>
          )}

          {/* Time of day */}
          {data.by_time_of_day?.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
              <h2 className="font-semibold text-gray-800 mb-4">By Time of Day</h2>
              <TimeOfDayBars byTimeOfDay={data.by_time_of_day} />
            </div>
          )}

          {/* Recent missed doses */}
          {data.recent_missed?.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
              <h2 className="font-semibold text-gray-800 mb-3">Recently Missed</h2>
              <ul className="divide-y divide-gray-100 text-sm" role="list">
                {data.recent_missed.map((m, i) => (
                  <li key={i} className="py-2 flex justify-between gap-2" role="listitem">
                    <span className="text-gray-700 font-medium truncate">{m.medicine_name}</span>
                    <span className="text-gray-400 flex-shrink-0">{fmtDate(m.date)} · {m.time}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* How is this calculated? */}
          <HowCalculated />
        </>
      )}
    </div>
  )
}

export default ReportsPage
