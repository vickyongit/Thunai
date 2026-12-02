import { request } from './api.js'

/**
 * Fetch the adherence summary report.
 * @param {number} days  7, 14 or 30
 * @param {string} [end] YYYY-MM-DD (defaults to today on the server)
 */
export async function getSummary(days = 7, end = '') {
  const params = new URLSearchParams({ days: String(days) })
  if (end) params.set('end', end)
  return request(`/api/reports/summary?${params.toString()}`)
}
