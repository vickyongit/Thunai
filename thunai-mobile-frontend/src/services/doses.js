import { apiRequest } from './api.js'

/**
 * Fetch today's dose schedule and summary.
 * Returns normalized `{ ok, data, error, status }` from apiRequest.
 */
export async function getToday() {
  return apiRequest('/api/doses/today', {
    method: 'GET',
    protectedCall: true,
  })
}

/**
 * Mark a dose as taken.
 * Returns normalized `{ ok, data, error, status }` from apiRequest.
 */
export async function takeDose(id) {
  return apiRequest(`/api/doses/${encodeURIComponent(id)}/take`, {
    method: 'POST',
    protectedCall: true,
  })
}

/**
 * Undo a taken dose back to pending (today only).
 * Returns normalized `{ ok, data, error, status }` from apiRequest.
 */
export async function undoDose(id) {
  return apiRequest(`/api/doses/${encodeURIComponent(id)}/undo`, {
    method: 'POST',
    protectedCall: true,
  })
}
