import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildMedicinePayload,
  createInitialMedicineForm,
  DAY_LABELS,
  FOOD_OPTIONS,
  mapServerValidationErrors,
  MAX_TIMES_PER_MEDICINE,
  validateMedicineForm,
} from '../utils/medicineValidation.js'
import Banner from './Banner.jsx'
import Button from './Button.jsx'
import Card from './Card.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import TextField from './TextField.jsx'

export default function MedicineForm({
  initial = null,
  onSave,
  onCancel,
  registerRequestCancel = null,
}) {
  const initialSnapshotRef = useRef(createInitialMedicineForm(initial))
  const [form, setForm] = useState(() => createInitialMedicineForm(initial))
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false)

  const savingRef = useRef(false)

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initialSnapshotRef.current),
    [form]
  )

  function setField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: '' }))
    setServerError('')
  }

  function handleChange(evt) {
    const { name, value, type, checked } = evt.target
    setField(name, type === 'checkbox' ? checked : value)
  }

  function handleTimeChange(index, value) {
    const next = [...form.times]
    next[index] = value
    setField('times', next)
  }

  function handleAddTime() {
    if (form.times.length >= MAX_TIMES_PER_MEDICINE) return
    setField('times', [...form.times, '12:00'])
  }

  function handleRemoveTime(index) {
    if (form.times.length <= 1) return
    setField(
      'times',
      form.times.filter((_, idx) => idx !== index)
    )
  }

  function handleToggleDay(dayIdx) {
    const next = form.days_of_week.includes(dayIdx)
      ? form.days_of_week.filter((d) => d !== dayIdx)
      : [...form.days_of_week, dayIdx]
    setField('days_of_week', next)
  }

  function handleRequestCancel() {
    if (savingRef.current) return
    if (isDirty) {
      setConfirmDiscardOpen(true)
      return
    }
    onCancel?.()
  }

  useEffect(() => {
    if (registerRequestCancel) {
      registerRequestCancel(handleRequestCancel)
    }
  })

  async function handleSubmit(evt) {
    evt.preventDefault()
    if (savingRef.current) return

    setServerError('')
    const clientErrors = validateMedicineForm(form)
    setErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) return

    savingRef.current = true
    setSaving(true)

    try {
      const payload = buildMedicinePayload(form)
      const res = await onSave(payload)
      if (!res?.ok) {
        const mapped = mapServerValidationErrors(res?.error)
        setErrors(mapped.fieldErrors)
        setServerError(mapped.generalError)
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && <Banner tone="error" message={serverError} />}

        <Card title="Medicine details">
          <div className="space-y-4">
            <TextField
              label="Medicine Name"
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="e.g. Metformin"
              error={errors.name}
              disabled={saving}
              required
            />

            <TextField
              label="Dosage"
              name="dosage"
              value={form.dosage}
              onChange={handleChange}
              placeholder="e.g. 500 mg"
              error={errors.dosage}
              disabled={saving}
              required
            />

            <TextField
              label="Pills per Dose"
              name="pills_per_dose"
              type="number"
              inputMode="numeric"
              min="1"
              max="20"
              value={form.pills_per_dose}
              onChange={handleChange}
              error={errors.pills_per_dose}
              disabled={saving}
              required
            />

            <div className="space-y-1.5">
              <label htmlFor="food_instruction" className="block text-base font-semibold text-slate-900">
                Food Instruction
              </label>
              <select
                id="food_instruction"
                name="food_instruction"
                value={form.food_instruction}
                onChange={handleChange}
                disabled={saving}
                aria-invalid={errors.food_instruction ? 'true' : undefined}
                className={`w-full min-h-[52px] px-4 py-3 text-base rounded-2xl border-2 bg-white text-slate-900 ${
                  errors.food_instruction ? 'border-red-600' : 'border-slate-300'
                }`}
              >
                {FOOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {errors.food_instruction && (
                <p role="alert" className="text-sm font-medium text-red-700">
                  {errors.food_instruction}
                </p>
              )}
            </div>
          </div>
        </Card>

        <Card title="Dose Times" subtitle={`Add 1 to ${MAX_TIMES_PER_MEDICINE} daily times`}>
          <div className="space-y-3">
            {form.times.map((timeVal, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <label htmlFor={`dose-time-${idx}`} className="sr-only">
                  Dose time {idx + 1}
                </label>
                <input
                  id={`dose-time-${idx}`}
                  type="time"
                  value={timeVal}
                  disabled={saving}
                  onChange={(evt) => handleTimeChange(idx, evt.target.value)}
                  className="flex-1 min-h-[52px] px-4 py-3 text-base rounded-2xl border-2 border-slate-300 bg-white text-slate-900 tabular-nums"
                />
                {form.times.length > 1 && (
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={saving}
                    aria-label={`Remove time ${idx + 1}`}
                    onClick={() => handleRemoveTime(idx)}
                  >
                    Remove
                  </Button>
                )}
              </div>
            ))}

            {form.times.length < MAX_TIMES_PER_MEDICINE && (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                disabled={saving}
                onClick={handleAddTime}
              >
                + Add time
              </Button>
            )}

            {errors.times && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {errors.times}
              </p>
            )}
          </div>
        </Card>

        <Card title="Schedule">
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-base font-semibold text-slate-900">Repeat *</legend>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { value: 'daily', label: 'Every day' },
                  { value: 'specific_days', label: 'Specific days' },
                ].map((opt) => {
                  const selected = form.repeat_type === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={saving}
                      aria-pressed={selected}
                      onClick={() => setField('repeat_type', opt.value)}
                      className={`min-h-[48px] px-4 py-3 rounded-2xl border-2 font-semibold text-base transition-colors ${
                        selected
                          ? 'bg-primary-700 text-white border-primary-700'
                          : 'bg-white text-slate-800 border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {errors.repeat_type && (
                <p role="alert" className="text-sm font-medium text-red-700">
                  {errors.repeat_type}
                </p>
              )}
            </fieldset>

            {form.repeat_type === 'specific_days' && (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-700">Select days (Mon–Sun)</p>
                <div className="grid grid-cols-4 gap-2">
                  {DAY_LABELS.map((label, dayIdx) => {
                    const selected = form.days_of_week.includes(dayIdx)
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={saving}
                        aria-pressed={selected}
                        onClick={() => handleToggleDay(dayIdx)}
                        className={`min-h-[48px] px-2 py-2 rounded-xl border-2 font-semibold text-sm transition-colors ${
                          selected
                            ? 'bg-primary-700 text-white border-primary-700'
                            : 'bg-white text-slate-800 border-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
                {errors.days_of_week && (
                  <p role="alert" className="text-sm font-medium text-red-700">
                    {errors.days_of_week}
                  </p>
                )}
              </div>
            )}

            <TextField
              label="Start Date"
              name="start_date"
              type="date"
              value={form.start_date}
              onChange={handleChange}
              error={errors.start_date}
              disabled={saving}
              required
            />

            <TextField
              label="End Date (optional)"
              name="end_date"
              type="date"
              value={form.end_date}
              onChange={handleChange}
              error={errors.end_date}
              disabled={saving}
            />
          </div>
        </Card>

        <Card title="Stock & Notes">
          <div className="space-y-4">
            <TextField
              label="Pills Remaining (optional)"
              name="pills_remaining"
              type="number"
              inputMode="numeric"
              min="0"
              max="10000"
              value={form.pills_remaining}
              onChange={handleChange}
              placeholder="Leave blank if unknown"
              error={errors.pills_remaining}
              disabled={saving}
            />

            <div className="flex items-center justify-between gap-4 py-1">
              <label htmlFor="is_active" className="text-base font-semibold text-slate-900 cursor-pointer">
                Active (taking this medicine)
              </label>
              <input
                id="is_active"
                name="is_active"
                type="checkbox"
                checked={form.is_active}
                onChange={handleChange}
                disabled={saving}
                className="h-7 w-7 min-w-[28px] rounded border-2 border-slate-400 accent-primary-700 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="remarks" className="block text-base font-semibold text-slate-900">
                Remarks (optional)
              </label>
              <textarea
                id="remarks"
                name="remarks"
                rows={2}
                maxLength={300}
                value={form.remarks}
                onChange={handleChange}
                disabled={saving}
                placeholder="Additional notes…"
                aria-invalid={errors.remarks ? 'true' : undefined}
                className={`w-full px-4 py-3 text-base rounded-2xl border-2 bg-white text-slate-900 placeholder:text-slate-400 ${
                  errors.remarks ? 'border-red-600' : 'border-slate-300'
                }`}
              />
              {errors.remarks && (
                <p role="alert" className="text-sm font-medium text-red-700">
                  {errors.remarks}
                </p>
              )}
            </div>
          </div>
        </Card>

        <div className="space-y-3 pt-2">
          <Button type="submit" fullWidth size="lg" loading={saving} disabled={saving}>
            {saving ? 'Saving…' : 'Save Medicine'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            size="lg"
            disabled={saving}
            onClick={handleRequestCancel}
          >
            Cancel
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Discard unsaved changes?"
        message="You have unsaved edits. Going back will discard them."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        confirmVariant="danger"
        onConfirm={() => {
          setConfirmDiscardOpen(false)
          onCancel?.()
        }}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </>
  )
}
