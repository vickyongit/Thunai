import React from 'react'
import { FOOD_LABELS, formatRepeatSummary } from '../utils/medicineValidation.js'
import Badge from './Badge.jsx'
import Button from './Button.jsx'

export default function MedicineCard({
  medicine,
  isToggling = false,
  onEdit,
  onDelete,
  onToggleActive,
}) {
  const isActive = medicine?.is_active !== false
  const medName = medicine?.name || 'Medicine'
  const times = Array.isArray(medicine?.times) ? medicine.times : []
  const repeatText = formatRepeatSummary(medicine)

  const pillCount = Number(medicine?.pills_per_dose)
  const metaParts = []
  if (medicine?.dosage) metaParts.push(String(medicine.dosage))
  if (Number.isFinite(pillCount) && pillCount > 0) {
    metaParts.push(`${pillCount} pill${pillCount === 1 ? '' : 's'} per dose`)
  }

  const foodText = medicine?.food_instruction
    ? FOOD_LABELS[medicine.food_instruction] || medicine.food_instruction
    : ''

  return (
    <article
      aria-label={`${medName}, ${isActive ? 'active' : 'paused'}`}
      className={`elder-card rounded-2xl border-2 p-5 shadow-sm space-y-4 transition-colors ${
        isActive ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50/80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 break-words">{medName}</h2>
            <Badge variant={isActive ? 'taken' : 'neutral'}>
              {isActive ? 'Active' : 'Paused'}
            </Badge>
          </div>
          {metaParts.length > 0 && (
            <p className="text-base text-slate-700">{metaParts.join(' · ')}</p>
          )}
        </div>
      </div>

      {times.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Dose times">
          {times.map((t) => (
            <span
              key={t}
              className="inline-flex items-center px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-800 text-sm font-semibold tabular-nums"
            >
              {t}
            </span>
          ))}
        </div>
      )}

      <dl className="grid grid-cols-1 gap-1.5 text-sm text-slate-700">
        <div className="flex items-center gap-2">
          <dt className="font-semibold text-slate-900">Schedule:</dt>
          <dd>{repeatText}</dd>
        </div>
        {foodText && (
          <div className="flex items-center gap-2">
            <dt className="font-semibold text-slate-900">Food:</dt>
            <dd>{foodText}</dd>
          </div>
        )}
        {medicine?.pills_remaining !== null && medicine?.pills_remaining !== undefined && (
          <div className="flex items-center gap-2">
            <dt className="font-semibold text-slate-900">Stock:</dt>
            <dd>{medicine.pills_remaining} left</dd>
          </div>
        )}
        {medicine?.end_date && (
          <div className="flex items-center gap-2">
            <dt className="font-semibold text-slate-900">Ends:</dt>
            <dd>{medicine.end_date}</dd>
          </div>
        )}
        {medicine?.remarks && (
          <div className="flex items-start gap-2">
            <dt className="font-semibold text-slate-900 shrink-0">Notes:</dt>
            <dd className="italic text-slate-600 break-words">{medicine.remarks}</dd>
          </div>
        )}
      </dl>

      <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-2">
        <Button
          variant="secondary"
          size="md"
          loading={isToggling}
          disabled={isToggling}
          aria-label={`${isActive ? 'Pause' : 'Resume'} (${medName})`}
          onClick={() => onToggleActive?.(medicine)}
        >
          {isActive ? 'Pause' : 'Resume'}
        </Button>

        <Button
          variant="secondary"
          size="md"
          disabled={isToggling}
          aria-label={`Edit (${medName})`}
          onClick={() => onEdit?.(medicine)}
        >
          Edit
        </Button>

        <Button
          variant="danger"
          size="md"
          disabled={isToggling}
          aria-label={`Delete (${medName})`}
          onClick={() => onDelete?.(medicine)}
        >
          Delete
        </Button>
      </div>
    </article>
  )
}
