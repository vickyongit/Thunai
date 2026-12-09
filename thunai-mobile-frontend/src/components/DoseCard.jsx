import React from 'react'
import {
  FOOD_LABELS,
  formatDeviceLocalTime,
  formatDoseStatusDetail,
} from '../utils/doseTime.js'
import Badge from './Badge.jsx'
import Button from './Button.jsx'

const CARD_ACCENTS = {
  taken: 'border-status-taken-border bg-emerald-50/40',
  pending: 'border-slate-200 bg-white',
  missed: 'border-status-missed-border bg-red-50/30',
}

export default function DoseCard({
  dose,
  serverTimeOffsetMs = 0,
  nowMs = Date.now(),
  isBusy = false,
  onTake,
  onUndo,
}) {
  const status =
    dose?.status === 'taken' || dose?.status === 'missed' || dose?.status === 'pending'
      ? dose.status
      : 'pending'

  const medicineName = dose?.name || 'Medicine'
  const scheduledTimeText = formatDeviceLocalTime(dose?.scheduled_at, dose?.scheduled_time)
  const detailText = formatDoseStatusDetail({
    scheduledAt: dose?.scheduled_at,
    status,
    wasLate: Boolean(dose?.was_late),
    takenAt: dose?.taken_at,
    serverTimeOffsetMs,
    nowMs,
  })

  const detailsParts = []
  if (dose?.dosage) detailsParts.push(String(dose.dosage))
  const pillCount = Number(dose?.pills_per_dose)
  if (Number.isFinite(pillCount) && pillCount > 0) {
    detailsParts.push(`${pillCount} pill${pillCount === 1 ? '' : 's'}`)
  }
  const foodLabel = dose?.food_instruction ? FOOD_LABELS[dose.food_instruction] || '' : ''
  if (foodLabel) detailsParts.push(foodLabel)

  const detailToneClass =
    status === 'taken'
      ? 'text-status-taken-text'
      : status === 'missed' || detailText.startsWith('Late by')
        ? 'text-status-missed-text'
        : detailText === 'Due now'
          ? 'text-status-pending-text font-semibold'
          : 'text-slate-700'

  return (
    <article
      aria-label={`${medicineName}, scheduled ${scheduledTimeText}, ${status}`}
      className={`elder-card rounded-2xl border-2 p-5 shadow-sm space-y-4 transition-colors ${
        CARD_ACCENTS[status] || CARD_ACCENTS.pending
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 break-words">
              {medicineName}
            </h2>
            <Badge variant={status} />
          </div>

          {detailsParts.length > 0 && (
            <p className="text-base text-slate-600">{detailsParts.join(' · ')}</p>
          )}
        </div>

        <div className="text-right shrink-0 space-y-0.5">
          <p className="text-lg font-bold text-slate-900 tabular-nums">
            {scheduledTimeText}
          </p>
          <p className={`text-sm font-medium ${detailToneClass}`}>{detailText}</p>
        </div>
      </div>

      <div>
        {status === 'taken' ? (
          <Button
            variant="secondary"
            size="md"
            fullWidth
            loading={isBusy}
            disabled={isBusy}
            aria-label={`Undo (${medicineName})`}
            onClick={() => onUndo?.(dose.id)}
          >
            {isBusy ? 'Updating…' : 'Undo'}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={isBusy}
            disabled={isBusy}
            aria-label={`Mark as Taken (${medicineName})`}
            onClick={() => onTake?.(dose.id)}
          >
            {isBusy ? 'Saving…' : 'Mark as Taken'}
          </Button>
        )}
      </div>
    </article>
  )
}
