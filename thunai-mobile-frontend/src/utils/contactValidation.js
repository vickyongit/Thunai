export const PHONE_RE = /^\+?\d{10,15}$/

export const PRIORITY_OPTIONS = [
  { value: 1, label: '1 — Primary' },
  { value: 2, label: '2 — Secondary' },
  { value: 3, label: '3 — Other' },
  { value: 4, label: '4 — Other' },
  { value: 5, label: '5 — Other' },
]

export function getPriorityLabel(priority) {
  const num = Number(priority)
  if (num === 1) return 'Primary'
  if (num === 2) return 'Secondary'
  return 'Other'
}

export function createInitialContactForm(initial = null) {
  if (!initial) {
    return {
      name: '',
      phone: '',
      relationship: '',
      priority: 3,
      notify_on_missed: true,
      consent_confirmed: false,
    }
  }

  return {
    name: initial.name ?? '',
    phone: initial.phone ?? '',
    relationship: initial.relationship ?? '',
    priority: Number(initial.priority) >= 1 ? Number(initial.priority) : 3,
    notify_on_missed: initial.notify_on_missed !== undefined ? Boolean(initial.notify_on_missed) : true,
    consent_confirmed: Boolean(initial.consent_confirmed),
  }
}

export function validateContactForm(form) {
  const errors = {}
  const name = String(form.name || '').trim()
  const phone = String(form.phone || '').trim()
  const relationship = String(form.relationship || '').trim()
  const priority = Number(form.priority)

  if (!name || name.length < 2 || name.length > 60) {
    errors.name = 'Name must be 2–60 characters.'
  }

  if (!phone || !PHONE_RE.test(phone)) {
    errors.phone = 'Phone must be 10–15 digits, optionally starting with +.'
  }

  if (!relationship || relationship.length > 30) {
    errors.relationship = 'Relationship is required (max 30 characters).'
  }

  if (!Number.isInteger(priority) || priority < 1) {
    errors.priority = 'Priority must be a positive whole number.'
  }

  if (!form.consent_confirmed) {
    errors.consent_confirmed = 'Please confirm you have this person’s permission.'
  }

  return errors
}

export function buildContactPayload(form) {
  return {
    name: String(form.name || '').trim(),
    phone: String(form.phone || '').trim(),
    relationship: String(form.relationship || '').trim(),
    priority: Number(form.priority),
    notify_on_missed: Boolean(form.notify_on_missed),
    consent_confirmed: Boolean(form.consent_confirmed),
  }
}
