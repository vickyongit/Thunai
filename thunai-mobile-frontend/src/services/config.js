/**
 * Build-time environment configuration validation for THUNAI Mobile.
 * Never hardcodes live backend or web URLs in source code.
 */
export function resolveAppConfig(env = import.meta.env || {}) {
  const rawApi = String(env.VITE_API_URL || '').trim()
  const rawWeb = String(env.VITE_WEB_URL || '').trim()

  if (!rawApi) {
    return {
      apiUrl: '',
      webUrl: '',
      error:
        'Missing VITE_API_URL configuration. Copy .env.example to .env, set VITE_API_URL to your THUNAI API HTTPS URL (no trailing slash), and rebuild.',
    }
  }

  const cleanedApi = rawApi.replace(/\/+$/, '')
  let parsedApi
  try {
    parsedApi = new URL(cleanedApi)
  } catch {
    return {
      apiUrl: '',
      webUrl: '',
      error: `Invalid VITE_API_URL (${rawApi}). Expected an absolute https:// URL without a trailing slash.`,
    }
  }

  const isLocalApi = parsedApi.hostname === 'localhost' || parsedApi.hostname === '127.0.0.1'
  if (parsedApi.protocol !== 'https:' && !(isLocalApi && parsedApi.protocol === 'http:')) {
    return {
      apiUrl: '',
      webUrl: '',
      error: `VITE_API_URL must use https:// (received ${rawApi}).`,
    }
  }

  let cleanedWeb = ''
  if (rawWeb) {
    cleanedWeb = rawWeb.replace(/\/+$/, '')
    try {
      const parsedWeb = new URL(cleanedWeb)
      const isLocalWeb = parsedWeb.hostname === 'localhost' || parsedWeb.hostname === '127.0.0.1'
      if (parsedWeb.protocol !== 'https:' && !(isLocalWeb && parsedWeb.protocol === 'http:')) {
        cleanedWeb = ''
      }
    } catch {
      cleanedWeb = ''
    }
  }

  return {
    apiUrl: cleanedApi,
    webUrl: cleanedWeb,
    error: null,
  }
}
