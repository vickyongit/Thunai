import { apiRequest } from './api.js'

/**
 * Fetch the logged-in user's profile.
 */
export async function get() {
  return apiRequest('/api/profile/', {
    method: 'GET',
    protectedCall: true,
  })
}

/**
 * Update allowed profile fields (`name`, `phone`, `age`, `gender`, `language`, `elder_mode`).
 */
export async function update(payload) {
  return apiRequest('/api/profile/', {
    method: 'PUT',
    body: payload,
    protectedCall: true,
  })
}
