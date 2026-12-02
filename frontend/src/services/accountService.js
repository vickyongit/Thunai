import { request } from './api.js'

export async function changePassword(currentPassword, newPassword) {
  return request('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  })
}

export async function logoutAllDevices() {
  return request('/api/auth/logout-all', {
    method: 'POST',
  })
}

export async function exportAccountData() {
  return request('/api/account/export')
}

export async function deleteAccount(password) {
  return request('/api/account', {
    method: 'DELETE',
    body: JSON.stringify({ password }),
  })
}
