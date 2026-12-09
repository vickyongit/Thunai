import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildContactPayload,
  createInitialContactForm,
  PRIORITY_OPTIONS,
  validateContactForm,
} from '../utils/contactValidation.js'
import Button from './Button.jsx'
import Card from './Card.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import TextField from './TextField.jsx'

export default function ContactForm({
  initial = null,
  onSave,
  onCancel,
  registerRequestCancel = null,
}) {
  const initialSnapshotRef = useRef(createInitialContactForm(initial))
  const [form, setForm] = useState(() => createInitialContactForm(initial))
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [serverDetails, setServerDetails] = useState([])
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
    setServerDetails([])
  }

  function handleChange(evt) {
    const { name, value, type, checked } = evt.target
    setField(name, type === 'checkbox' ? checked : name === 'priority' ? Number(value) : value)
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
    setServerDetails([])
    const clientErrors = validateContactForm(form)
    setErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) return

    savingRef.current = true
    setSaving(true)

    try {
      const payload = buildContactPayload(form)
      const res = await onSave(payload)
      if (!res?.ok) {
        const msg = res?.error?.message || 'Could not save contact.'
        const details = Array.isArray(res?.error?.details) ? res.error.details : []
        setServerError(msg)
        setServerDetails(details.filter((d) => typeof d === 'string' && d.trim()))
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-50 border-2 border-red-300 text-red-900 space-y-1.5"
          >
            <p className="text-base font-bold">{serverError}</p>
            {serverDetails.length > 0 && (
              <ul className="list-disc pl-5 space-y-0.5 text-sm">
                {serverDetails.map((item, idx) => (
                  <li key={`${idx}-${item}`}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Card title="Contact details">
          <div className="space-y-4">
            <TextField
              label="Full Name"
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="e.g. Karthik Sundar"
              error={errors.name}
              disabled={saving}
              required
            />

            <TextField
              label="Phone Number"
              name="phone"
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={handleChange}
              placeholder="e.g. +919876543210"
              helperText="10–15 digits, optionally starting with +"
              error={errors.phone}
              disabled={saving}
              required
            />

            <TextField
              label="Relationship"
              name="relationship"
              value={form.relationship}
              onChange={handleChange}
              placeholder="e.g. son, daughter, doctor"
              error={errors.relationship}
              disabled={saving}
              required
            />

            <div className="space-y-1.5">
              <label htmlFor="priority" className="block text-base font-semibold text-slate-900">
                Priority
              </label>
              <select
                id="priority"
                name="priority"
                value={form.priority}
                onChange={handleChange}
                disabled={saving}
                aria-invalid={errors.priority ? 'true' : undefined}
                className="w-full min-h-[52px] px-4 py-3 text-base rounded-2xl border-2 border-slate-300 bg-white text-slate-900"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-sm text-slate-600">
                Only one Primary and one Secondary contact can be set.
              </p>
              {errors.priority && (
                <p role="alert" className="text-sm font-medium text-red-700">
                  {errors.priority}
                </p>
              )}
            </div>
          </div>
        </Card>

        <Card title="Alerts & Permission">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <input
                id="notify_on_missed"
                name="notify_on_missed"
                type="checkbox"
                checked={form.notify_on_missed}
                onChange={handleChange}
                disabled={saving}
                className="mt-1 h-7 w-7 min-w-[28px] rounded border-2 border-slate-400 accent-primary-700 cursor-pointer"
              />
              <label htmlFor="notify_on_missed" className="text-base text-slate-900 cursor-pointer">
                Notify on missed dose
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-start gap-3">
                <input
                  id="consent_confirmed"
                  name="consent_confirmed"
                  type="checkbox"
                  checked={Boolean(form.consent_confirmed)}
                  onChange={handleChange}
                  disabled={saving}
                  aria-invalid={errors.consent_confirmed ? 'true' : undefined}
                  aria-describedby={errors.consent_confirmed ? 'consent-error' : undefined}
                  className="mt-1 h-7 w-7 min-w-[28px] rounded border-2 border-slate-400 accent-primary-700 cursor-pointer"
                />
                <label htmlFor="consent_confirmed" className="text-base text-slate-900 leading-relaxed cursor-pointer">
                  I have this person&apos;s permission to share my missed-dose alerts with them.
                </label>
              </div>
              {errors.consent_confirmed && (
                <p id="consent-error" role="alert" className="text-sm font-medium text-red-700">
                  {errors.consent_confirmed}
                </p>
              )}
            </div>
          </div>
        </Card>

        <div className="space-y-3 pt-2">
          <Button type="submit" fullWidth size="lg" loading={saving} disabled={saving}>
            {saving ? 'Saving…' : 'Save Contact'}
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
        message="You have unsaved contact edits. Going back will discard them."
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
