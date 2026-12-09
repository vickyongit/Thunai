import { apiRequest } from './api.js'

/**
 * Fetch today's wellness coach summary and tips.
 */
export async function getToday() {
  return apiRequest('/api/coach/today', {
    method: 'GET',
    protectedCall: true,
  })
}

/**
 * Request refreshed wellness coach tips for today.
 */
export async function refresh() {
  return apiRequest('/api/coach/refresh', {
    method: 'POST',
    protectedCall: true,
  })
}
