export const FOOD_LABELS = {
  before_food: 'Before food',
  after_food: 'After food',
  with_food: 'With food',
  any: '',
}

export function parseIsoDate(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return null
  const date = new Date(isoStr)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatScheduleDate(dateStr, serverTimeIso) {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number)
    const localDate = new Date(y, m - 1, d)
    if (!Number.isNaN(localDate.getTime())) {
      return localDate.toLocaleDateString([], {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      })
    }
  }

  const serverDate = parseIsoDate(serverTimeIso)
  const fallback = serverDate || new Date()
  return fallback.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

export function formatDeviceLocalTime(isoStr, fallbackTimeStr = '') {
  const date = parseIsoDate(isoStr)
  if (date) {
    return date.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    })
  }
  return fallbackTimeStr || '—'
}

export function formatMinutesSpan(totalMinutes) {
  const mins = Math.max(0, Math.round(totalMinutes))
  if (mins >= 60) {
    const hours = Math.floor(mins / 60)
    const rem = mins % 60
    return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`
  }
  return `${mins} min`
}

/**
 * Compute status detail / countdown from ISO timestamps using device clock
 * corrected by `serverTimeOffsetMs = Date.now() - serverTimeMs`.
 */
export function formatDoseStatusDetail({
  scheduledAt,
  status,
  wasLate = false,
  takenAt = null,
  serverTimeOffsetMs = 0,
  nowMs = Date.now(),
}) {
  if (status === 'taken') {
    const takenDate = parseIsoDate(takenAt)
    const timeText = takenDate
      ? `Taken at ${takenDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'Taken'
    return wasLate ? `${timeText} · Late` : timeText
  }

  const scheduledDate = parseIsoDate(scheduledAt)
  if (!scheduledDate) {
    return status === 'missed' ? 'Missed' : 'Scheduled today'
  }

  const adjustedNowMs = nowMs - (Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0)
  const diffMs = scheduledDate.getTime() - adjustedNowMs

  if (status === 'missed') {
    const lateMins = Math.floor(-diffMs / 60000)
    if (lateMins < 1) return 'Missed'
    return `Late by ${formatMinutesSpan(lateMins)}`
  }

  // Pending status
  if (diffMs > 5 * 60 * 1000) {
    return `In ${formatMinutesSpan(diffMs / 60000)}`
  }
  if (diffMs >= -60 * 1000) {
    return 'Due now'
  }
  const overdueMins = Math.floor(-diffMs / 60000)
  return `Late by ${formatMinutesSpan(overdueMins)}`
}

export function sortDosesByTime(doses) {
  if (!Array.isArray(doses)) return []
  return [...doses].sort((a, b) => {
    const aDate = parseIsoDate(a?.scheduled_at)
    const bDate = parseIsoDate(b?.scheduled_at)
    if (aDate && bDate) {
      return aDate.getTime() - bDate.getTime()
    }
    if (aDate) return -1
    if (bDate) return 1
    return String(a?.scheduled_time || '').localeCompare(String(b?.scheduled_time || ''))
  })
}

export function computeSummaryFromDoses(doses) {
  const list = Array.isArray(doses) ? doses : []
  let taken = 0
  let pending = 0
  let missed = 0
  for (const dose of list) {
    if (dose?.status === 'taken') taken += 1
    else if (dose?.status === 'missed') missed += 1
    else pending += 1
  }
  return {
    total: list.length,
    taken,
    pending,
    missed,
  }
}
