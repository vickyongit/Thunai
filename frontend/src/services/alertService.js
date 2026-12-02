import { request } from './api.js'

export async function getAlerts(limit = 20) {
  return request(`/api/alerts?limit=${encodeURIComponent(limit)}`)
}

export async function sendTestAlert(contactId) {
  return request(`/api/contacts/${contactId}/test-alert`, {
    method: 'POST',
  })
}
