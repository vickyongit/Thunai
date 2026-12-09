import { apiRequest } from './api.js'

/**
 * List the logged-in user's trusted contacts sorted by priority.
 */
export async function list() {
  return apiRequest('/api/contacts/', {
    method: 'GET',
    protectedCall: true,
  })
}

/**
 * Create a new trusted contact.
 */
export async function create(payload) {
  return apiRequest('/api/contacts/', {
    method: 'POST',
    body: payload,
    protectedCall: true,
  })
}

/**
 * Update an existing trusted contact.
 */
export async function update(id, payload) {
  return apiRequest(`/api/contacts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: payload,
    protectedCall: true,
  })
}

/**
 * Delete a trusted contact.
 */
export async function remove(id) {
  return apiRequest(`/api/contacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    protectedCall: true,
  })
}

/**
 * Send a test alert to a consented trusted contact.
 */
export async function testAlert(id) {
  return apiRequest(`/api/contacts/${encodeURIComponent(id)}/test-alert`, {
    method: 'POST',
    protectedCall: true,
  })
}
