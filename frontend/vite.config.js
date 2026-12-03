import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

function validateProdApiUrl(env) {
  const raw = String(env.VITE_API_URL || process.env.VITE_API_URL || '').trim()
  if (!raw) {
    throw new Error(
      'Missing VITE_API_URL for production build. Set VITE_API_URL to your Thunai API HTTPS URL (for example, https://thunai-api.onrender.com, no trailing slash) before running npm run build.'
    )
  }

  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(
      `Invalid VITE_API_URL (${raw}). Expected an absolute https:// URL without a trailing slash.`
    )
  }

  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
    throw new Error(`VITE_API_URL must use https:// in production (got ${raw}).`)
  }
  if (raw.endsWith('/')) {
    throw new Error(`VITE_API_URL must not have a trailing slash (got ${raw}).`)
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'production') {
    const env = loadEnv(mode, process.cwd(), '')
    validateProdApiUrl(env)
  }

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
  }
})
