import { apiRequest } from './api.js'

/**
 * Fetch adherence summary report for the last 7, 14, or 30 days.
 * @param {number} days
 * @param {string} [end] Optional YYYY-MM-DD end date
 */
export async function getSummary(days = 7, end = '') {
  const params = new URLSearchParams({ days: String(days) })
  if (end) {
    params.set('end', String(end))
  }
  return apiRequest(`/api/reports/summary?${params.toString()}`, {
    method: 'GET',
    protectedCall: true,
  })
}
