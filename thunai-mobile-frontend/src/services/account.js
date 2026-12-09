import { apiRequest } from './api.js'

/**
 * Change the signed-in user's password. Backend returns a fresh JWT and invalidates other devices.
 */
export async function changePassword(currentPassword, newPassword) {
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: {
      current_password: currentPassword,
      new_password: newPassword,
    },
    protectedCall: true,
  })
}

/**
 * Sign out of all other devices; backend returns a fresh JWT for the current session.
 */
export async function logoutAllDevices() {
  return apiRequest('/api/auth/logout-all', {
    method: 'POST',
    protectedCall: true,
  })
}

/**
 * Permanently delete the signed-in user account and all associated data.
 */
export async function deleteAccount(password) {
  return apiRequest('/api/account', {
    method: 'DELETE',
    body: { password },
    protectedCall: true,
  })
}
