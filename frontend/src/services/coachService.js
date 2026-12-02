import { request } from './api.js'

export async function getToday() {
  return request('/api/coach/today')
}

export async function refresh() {
  return request('/api/coach/refresh', {
    method: 'POST',
  })
}
