import { apiRequest } from './api.js'

/**
 * List the logged-in user's non-deleted medicines.
 * Optional `activeOnly=true` passes `?active=true`.
 */
export async function list(activeOnly = false) {
  const qs = activeOnly ? '?active=true' : ''
  return apiRequest(`/api/medicines/${qs}`, {
    method: 'GET',
    protectedCall: true,
  })
}

/**
 * Get a single medicine by id.
 */
export async function get(id) {
  return apiRequest(`/api/medicines/${encodeURIComponent(id)}`, {
    method: 'GET',
    protectedCall: true,
  })
}

/**
 * Create a medicine.
 */
export async function create(payload) {
  return apiRequest('/api/medicines/', {
    method: 'POST',
    body: payload,
    protectedCall: true,
  })
}

/**
 * Update a medicine by id (or toggle `is_active`).
 */
export async function update(id, payload) {
  return apiRequest(`/api/medicines/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: payload,
    protectedCall: true,
  })
}

/**
 * Soft-delete a medicine by id.
 */
export async function remove(id) {
  return apiRequest(`/api/medicines/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    protectedCall: true,
  })
}
