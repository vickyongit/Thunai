import React, { useState } from 'react'

export const TIME_BUCKET_LABELS = {
  morning: 'Morning (05:00–11:59)',
  afternoon: 'Afternoon (12:00–16:59)',
  evening: 'Evening (17:00–20:59)',
  night: 'Night (21:00–04:59)',
}

export function getAdherenceMeta(pct) {
  if (pct === null || pct === undefined) {
    return {
      color: '#64748b',
      textClass: 'text-slate-700',
      label: 'No data yet',
      display: '—',
    }
  }
  if (pct >= 90) {
    return {
      color: '#15803d',
      textClass: 'text-status-taken-text',
      label: 'Great job',
      display: `${pct}%`,
    }
  }
  if (pct >= 70) {
    return {
      color: '#b45309',
      textClass: 'text-status-pending-text',
      label: 'Good, can improve',
      display: `${pct}%`,
    }
  }
  return {
    color: '#b91c1c',
    textClass: 'text-status-missed-text',
    label: 'Needs attention',
    display: `${pct}%`,
  }
}

export function AdherenceRingSvg({ pct }) {
  const r = 52
  const circumference = 2 * Math.PI * r
  const hasPct = typeof pct === 'number' && Number.isFinite(pct)
  const clampedPct = hasPct ? Math.max(0, Math.min(100, pct)) : 0
  const filled = (clampedPct / 100) * circumference
  const meta = getAdherenceMeta(hasPct ? pct : null)
  const summary = `Adherence ring: ${hasPct ? `${pct}%` : 'No data yet'}. ${meta.label}`

  return (
    <div className="flex flex-col items-center gap-2" role="img" aria-label={summary}>
      <svg width="144" height="144" viewBox="0 0 144 144" aria-hidden="true">
        <circle cx="72" cy="72" r={r} fill="none" stroke="#e2e8f0" strokeWidth="14" />
        {hasPct && (
          <circle
            cx="72"
            cy="72"
            r={r}
            fill="none"
            stroke={meta.color}
            strokeWidth="14"
            strokeDasharray={`${filled} ${circumference - filled}`}
            strokeLinecap="round"
            transform="rotate(-90 72 72)"
          />
        )}
        <text
          x="72"
          y="66"
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize="24"
          fontWeight="700"
          fill={meta.color}
        >
          {meta.display}
        </text>
        <text x="72" y="90" textAnchor="middle" fontSize="11" fontWeight="600" fill="#475569">
          {hasPct ? 'adherence' : 'no doses'}
        </text>
      </svg>
      <p className={`text-base font-bold ${meta.textClass}`}>{meta.label}</p>
    </div>
  )
}

export function DailyStackedBarSvg({ daily = [], showTable = false }) {
  const [selectedDay, setSelectedDay] = useState(null)
  const safeDaily = Array.isArray(daily) ? daily : []

  if (showTable) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse" aria-label="Daily doses table">
          <thead>
            <tr className="bg-slate-100 text-slate-800">
              <th className="text-left px-3 py-2 font-bold border-b border-slate-300">Date</th>
              <th className="text-left px-3 py-2 font-bold border-b border-slate-300">Day</th>
              <th className="text-center px-2 py-2 font-bold border-b border-slate-300">Taken</th>
              <th className="text-center px-2 py-2 font-bold border-b border-slate-300">Missed</th>
              <th className="text-center px-2 py-2 font-bold border-b border-slate-300">Pending</th>
              <th className="text-center px-2 py-2 font-bold border-b border-slate-300">Adherence</th>
            </tr>
          </thead>
          <tbody>
            {safeDaily.map((d, idx) => (
              <tr key={d?.date || idx} className="border-b border-slate-200">
                <td className="px-3 py-2 text-slate-900 tabular-nums whitespace-nowrap">
                  {d?.date || '—'}
                </td>
                <td className="px-3 py-2 text-slate-700">{d?.weekday || '—'}</td>
                <td className="px-2 py-2 text-center font-semibold text-status-taken-text">
                  {d?.taken ?? 0}
                </td>
                <td className="px-2 py-2 text-center font-semibold text-status-missed-text">
                  {d?.missed ?? 0}
                </td>
                <td className="px-2 py-2 text-center font-semibold text-status-pending-text">
                  {d?.pending ?? 0}
                </td>
                <td className="px-2 py-2 text-center text-slate-800">
                  {d?.adherence_percent !== null && d?.adherence_percent !== undefined
                    ? `${d.adherence_percent}%`
                    : 'No data yet'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  const maxTotal = Math.max(
    1,
    ...safeDaily.map((d) => (d?.taken ?? 0) + (d?.missed ?? 0) + (d?.pending ?? 0))
  )
  const colWidth = 40
  const svgWidth = Math.max(280, safeDaily.length * colWidth + 8)
  const chartTop = 20
  const chartHeight = 100
  const baselineY = chartTop + chartHeight
  const svgHeight = baselineY + 26

  const missedDaysCount = safeDaily.filter((d) => (d?.missed ?? 0) > 0).length
  const totalTakenCount = safeDaily.reduce((acc, d) => acc + (d?.taken ?? 0), 0)
  const summary = `Daily bar chart covering ${safeDaily.length} days: ${totalTakenCount} taken total, ${missedDaysCount} day${missedDaysCount === 1 ? '' : 's'} with missed doses.`

  const activeDay = selectedDay
    ? safeDaily.find((d) => d?.date === selectedDay.date) || selectedDay
    : null

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto pb-2" role="img" aria-label={summary}>
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block"
        >
          <line
            x1="0"
            y1={baselineY}
            x2={svgWidth}
            y2={baselineY}
            stroke="#cbd5e1"
            strokeWidth="1.5"
          />

          {safeDaily.map((d, idx) => {
            const taken = d?.taken ?? 0
            const missed = d?.missed ?? 0
            const pending = d?.pending ?? 0
            const total = taken + missed + pending

            const x = 4 + idx * colWidth
            const barWidth = 24
            const barX = x + (colWidth - barWidth) / 2

            const takenH = total > 0 ? (taken / maxTotal) * chartHeight : 0
            const missedH = total > 0 ? (missed / maxTotal) * chartHeight : 0
            const pendingH = total > 0 ? (pending / maxTotal) * chartHeight : 0

            const takenY = baselineY - takenH
            const missedY = takenY - missedH
            const pendingY = missedY - pendingH
            const topY = total > 0 ? pendingY : baselineY - 4

            const isSelected = activeDay?.date && activeDay.date === d?.date

            return (
              <g
                key={d?.date || idx}
                role="button"
                tabIndex={0}
                aria-label={`${d?.date || 'Day'} (${d?.weekday || ''}): ${taken} taken, ${missed} missed, ${pending} pending`}
                onClick={() => setSelectedDay(isSelected ? null : d)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSelectedDay(isSelected ? null : d)
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {isSelected && (
                  <rect
                    x={x + 2}
                    y="2"
                    width={colWidth - 4}
                    height={svgHeight - 4}
                    rx="6"
                    fill="#f0fdfa"
                    stroke="#0f766e"
                    strokeWidth="1.5"
                  />
                )}

                {total === 0 ? (
                  <rect
                    x={barX}
                    y={baselineY - 4}
                    width={barWidth}
                    height="4"
                    rx="2"
                    fill="#cbd5e1"
                  />
                ) : (
                  <>
                    {takenH > 0 && (
                      <rect x={barX} y={takenY} width={barWidth} height={takenH} fill="#16a34a" />
                    )}
                    {missedH > 0 && (
                      <rect x={barX} y={missedY} width={barWidth} height={missedH} fill="#dc2626" />
                    )}
                    {pendingH > 0 && (
                      <rect
                        x={barX}
                        y={pendingY}
                        width={barWidth}
                        height={pendingH}
                        fill="#eab308"
                      />
                    )}
                  </>
                )}

                <text
                  x={x + colWidth / 2}
                  y={Math.max(12, topY - 4)}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#334155"
                >
                  {total > 0 ? total : '0'}
                </text>

                <text
                  x={x + colWidth / 2}
                  y={baselineY + 16}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isSelected ? '700' : '600'}
                  fill={isSelected ? '#0f766e' : '#334155'}
                >
                  {d?.weekday || '—'}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      {activeDay && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-slate-100 border border-slate-300 text-sm text-slate-900 space-y-1"
        >
          <p className="font-bold">
            {activeDay.date} ({activeDay.weekday || 'Day'})
          </p>
          <p>
            Taken: {activeDay.taken ?? 0} · Missed: {activeDay.missed ?? 0} · Pending:{' '}
            {activeDay.pending ?? 0}
          </p>
          <p className="font-semibold">
            Adherence:{' '}
            {activeDay.adherence_percent !== null && activeDay.adherence_percent !== undefined
              ? `${activeDay.adherence_percent}%`
              : 'No data yet'}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-4 text-sm text-slate-800 pt-1">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-3.5 h-3.5 rounded-sm bg-green-600 inline-block" aria-hidden="true" />
          ✓ Taken
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-3.5 h-3.5 rounded-sm bg-red-600 inline-block" aria-hidden="true" />
          ✕ Missed
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-3.5 h-3.5 rounded-sm bg-yellow-500 inline-block" aria-hidden="true" />
          ◷ Pending
        </span>
      </div>
    </div>
  )
}

export function HorizontalMetricBarsSvg({ items = [], type = 'medicine' }) {
  const safeItems = Array.isArray(items) ? items : []
  if (safeItems.length === 0) {
    return <p className="text-base text-slate-600">No data yet.</p>
  }

  return (
    <ul
      className="space-y-4"
      aria-label={type === 'medicine' ? 'Adherence by medicine' : 'Adherence by time of day'}
    >
      {safeItems.map((item, idx) => {
        const label =
          type === 'medicine'
            ? item?.name || 'Medicine'
            : TIME_BUCKET_LABELS[item?.bucket] || item?.bucket || 'Period'
        const taken = item?.taken ?? 0
        const missed = item?.missed ?? 0
        const pending = item?.pending ?? 0
        const pct = item?.adherence_percent ?? null
        const meta = getAdherenceMeta(pct)
        const hasPct = typeof pct === 'number' && Number.isFinite(pct)
        const fillPct = hasPct ? Math.max(0, Math.min(100, pct)) : 0
        const summary = `${label}: ${taken} taken, ${missed} missed${
          type === 'medicine' ? `, ${pending} pending` : ''
        }. Adherence: ${hasPct ? `${pct}%` : 'No data yet'}`

        return (
          <li key={item?.medicine_id || item?.bucket || idx} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 flex-wrap">
              <span className="text-base font-bold text-slate-900 break-words">{label}</span>
              <span className={`text-sm font-bold ${meta.textClass}`}>
                {hasPct ? `${pct}%` : 'No data yet'}
              </span>
            </div>

            <div role="img" aria-label={summary}>
              <svg
                width="100%"
                height="14"
                viewBox="0 0 100 10"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="block rounded-full overflow-hidden"
              >
                <rect x="0" y="0" width="100" height="10" rx="5" fill="#e2e8f0" />
                {hasPct && fillPct > 0 && (
                  <rect x="0" y="0" width={fillPct} height="10" rx="5" fill={meta.color} />
                )}
              </svg>
            </div>

            <p className="text-sm text-slate-700">
              {taken} taken · {missed} missed
              {type === 'medicine' && pending > 0 ? ` · ${pending} pending` : ''}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
