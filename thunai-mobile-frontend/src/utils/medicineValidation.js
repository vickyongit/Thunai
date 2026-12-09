// Backend weekday convention: 0 = Monday .. 6 = Sunday
export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const FOOD_OPTIONS = [
  { value: 'any', label: 'Any time' },
  { value: 'before_food', label: 'Before food' },
  { value: 'after_food', label: 'After food' },
  { value: 'with_food', label: 'With food' },
]

export const FOOD_LABELS = {
  before_food: 'Before food',
  after_food: 'After food',
  with_food: 'With food',
  any: 'Any time',
}

export const MAX_TIMES_PER_MEDICINE = 6
export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function localTodayDateString(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatRepeatSummary(med) {
  if (!med || med.repeat_type === 'daily') return 'Every day'
  const rawDays = Array.isArray(med.days_of_week) ? med.days_of_week : []
  const labels = rawDays
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort((a, b) => a - b)
    .map((d) => DAY_LABELS[d])
  return labels.length > 0 ? labels.join(', ') : 'Specific days'
}

export function createInitialMedicineForm(initial = null) {
  const today = localTodayDateString()
  if (!initial) {
    return {
      name: '',
      dosage: '',
      pills_per_dose: 1,
      times: ['08:00'],
      repeat_type: 'daily',
      days_of_week: [],
      start_date: today,
      end_date: '',
      food_instruction: 'any',
      remarks: '',
      pills_remaining: '',
      is_active: true,
    }
  }

  return {
    name: initial.name ?? '',
    dosage: initial.dosage ?? '',
    pills_per_dose: initial.pills_per_dose ?? 1,
    times: Array.isArray(initial.times) && initial.times.length > 0 ? [...initial.times] : ['08:00'],
    repeat_type: initial.repeat_type === 'specific_days' ? 'specific_days' : 'daily',
    days_of_week: Array.isArray(initial.days_of_week) ? [...initial.days_of_week] : [],
    start_date: initial.start_date || today,
    end_date: initial.end_date || '',
    food_instruction: initial.food_instruction || 'any',
    remarks: initial.remarks ?? '',
    pills_remaining:
      initial.pills_remaining !== null && initial.pills_remaining !== undefined
        ? String(initial.pills_remaining)
        : '',
    is_active: initial.is_active !== undefined ? Boolean(initial.is_active) : true,
  }
}

export function validateMedicineForm(form) {
  const errors = {}
  const name = String(form.name || '').trim()
  const dosage = String(form.dosage || '').trim()

  if (!name || name.length < 2 || name.length > 80) {
    errors.name = 'Name must be 2–80 characters.'
  }

  if (!dosage || dosage.length < 1 || dosage.length > 50) {
    errors.dosage = 'Dosage must be 1–50 characters (e.g. "500 mg").'
  }

  const rawPills = form.pills_per_dose
  const ppd = Number(rawPills)
  if (rawPills === '' || rawPills === null || !Number.isInteger(ppd) || ppd < 1 || ppd > 20) {
    errors.pills_per_dose = 'Pills per dose must be a whole number from 1 to 20.'
  }

  const times = Array.isArray(form.times) ? form.times : []
  if (times.length === 0 || times.length > MAX_TIMES_PER_MEDICINE) {
    errors.times = `Add 1 to ${MAX_TIMES_PER_MEDICINE} dose times.`
  } else {
    const badTimes = times.filter((t) => typeof t !== 'string' || !TIME_RE.test(t))
    if (badTimes.length > 0) {
      errors.times = 'Use valid HH:MM 24-hour times.'
    } else if (new Set(times).size !== times.length) {
      errors.times = 'Duplicate times are not allowed.'
    }
  }

  if (!['daily', 'specific_days'].includes(form.repeat_type)) {
    errors.repeat_type = 'Select Every day or Specific days.'
  }

  if (form.repeat_type === 'specific_days') {
    const days = Array.isArray(form.days_of_week) ? form.days_of_week : []
    if (days.length === 0) {
      errors.days_of_week = 'Select at least one day of the week.'
    }
  }

  const startDate = String(form.start_date || '').trim()
  if (!startDate || !DATE_RE.test(startDate)) {
    errors.start_date = 'Start date must be a valid YYYY-MM-DD date.'
  }

  const endDate = String(form.end_date || '').trim()
  if (endDate) {
    if (!DATE_RE.test(endDate)) {
      errors.end_date = 'End date must be a valid YYYY-MM-DD date.'
    } else if (startDate && DATE_RE.test(startDate) && endDate < startDate) {
      errors.end_date = 'End date must not be before start date.'
    }
  }

  if (form.pills_remaining !== '' && form.pills_remaining !== null && form.pills_remaining !== undefined) {
    const pr = Number(form.pills_remaining)
    if (!Number.isInteger(pr) || pr < 0 || pr > 10000) {
      errors.pills_remaining = 'Stock must be a whole number from 0 to 10000.'
    }
  }

  if (form.remarks && String(form.remarks).length > 300) {
    errors.remarks = 'Remarks must be 300 characters or fewer.'
  }

  return errors
}

export function buildMedicinePayload(form) {
  const times = [...new Set(form.times)].sort()
  const daysOfWeek =
    form.repeat_type === 'specific_days'
      ? [...new Set(form.days_of_week)].sort((a, b) => a - b)
      : []

  return {
    name: String(form.name || '').trim(),
    dosage: String(form.dosage || '').trim(),
    pills_per_dose: Number(form.pills_per_dose),
    times,
    repeat_type: form.repeat_type,
    days_of_week: daysOfWeek,
    start_date: String(form.start_date || '').trim() || localTodayDateString(),
    end_date: String(form.end_date || '').trim() || null,
    food_instruction: form.food_instruction || 'any',
    remarks: String(form.remarks || '').trim() || null,
    pills_remaining:
      form.pills_remaining !== '' && form.pills_remaining !== null && form.pills_remaining !== undefined
        ? Number(form.pills_remaining)
        : null,
    is_active: Boolean(form.is_active),
  }
}

const VALIDATION_FIELD_KEYS = new Set([
  'name',
  'dosage',
  'pills_per_dose',
  'times',
  'repeat_type',
  'days_of_week',
  'start_date',
  'end_date',
  'food_instruction',
  'remarks',
  'pills_remaining',
  'is_active',
])

function matchDetailToField(msg) {
  const lower = msg.toLowerCase()
  if (lower.includes('name')) return 'name'
  if (lower.includes('dosage')) return 'dosage'
  if (lower.includes('pills_per_dose')) return 'pills_per_dose'
  if (lower.includes('times') || lower.includes('invalid time') || lower.includes('hh:mm')) return 'times'
  if (lower.includes('days_of_week')) return 'days_of_week'
  if (lower.includes('repeat_type')) return 'repeat_type'
  if (lower.includes('end_date')) return 'end_date'
  if (lower.includes('start_date')) return 'start_date'
  if (lower.includes('food_instruction')) return 'food_instruction'
  if (lower.includes('remarks')) return 'remarks'
  if (lower.includes('pills_remaining')) return 'pills_remaining'
  if (lower.includes('is_active')) return 'is_active'
  return null
}

/**
 * Map backend validation error + details array (`["...", ...]` or `[{field, message}]`)
 * into `{ fieldErrors, generalError }`.
 */
export function mapServerValidationErrors(error) {
  const fieldErrors = {}
  const unmapped = []

  if (!error) {
    return { fieldErrors, generalError: 'Could not save medicine.' }
  }

  const rawDetails = Array.isArray(error.details) ? error.details : []

  if (rawDetails.length > 0) {
    for (const item of rawDetails) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const key = String(item.field || '')
        const msg = String(item.message || '')
        if (VALIDATION_FIELD_KEYS.has(key) && msg) {
          fieldErrors[key] = fieldErrors[key] ? `${fieldErrors[key]} ${msg}` : msg
        } else if (msg) {
          unmapped.push(msg)
        }
      } else if (typeof item === 'string' && item.trim()) {
        const field = matchDetailToField(item)
        if (field) {
          fieldErrors[field] = fieldErrors[field] ? `${fieldErrors[field]} ${item}` : item
        } else {
          unmapped.push(item)
        }
      }
    }
  } else if (typeof error.message === 'string' && error.message.trim()) {
    const field = error.code === 'VALIDATION_ERROR' ? matchDetailToField(error.message) : null
    if (field) {
      fieldErrors[field] = error.message
    } else {
      unmapped.push(error.message)
    }
  }

  const generalError =
    unmapped.length > 0
      ? unmapped[0]
      : Object.keys(fieldErrors).length > 0
        ? 'Please fix the highlighted fields.'
        : error.message || 'Could not save medicine.'

  return { fieldErrors, generalError }
}
