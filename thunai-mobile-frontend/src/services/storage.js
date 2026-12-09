/**
 * Storage abstraction over @capacitor/preferences with localStorage fallback.
 *
 * NOTE: @capacitor/preferences stores data unencrypted in Android SharedPreferences
 * (and localStorage on the web). Before a public production release, replace the
 * implementation inside this single module with encrypted/keystore storage so auth
 * tokens are encrypted at rest.
 */
import { Preferences } from '@capacitor/preferences'

function hasLocalStorage() {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
  } catch {
    return false
  }
}

export async function getItem(key) {
  try {
    const result = await Preferences.get({ key })
    if (result && result.value !== undefined) {
      return result.value
    }
  } catch {
    // Fall back to localStorage below
  }

  if (hasLocalStorage()) {
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  }
  return null
}

export async function setItem(key, value) {
  const stringValue = value === null || value === undefined ? '' : String(value)
  try {
    await Preferences.set({ key, value: stringValue })
    return true
  } catch {
    // Fall back to localStorage below
  }

  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(key, stringValue)
      return true
    } catch {
      return false
    }
  }
  return false
}

export async function removeItem(key) {
  try {
    await Preferences.remove({ key })
    return true
  } catch {
    // Fall back to localStorage below
  }

  if (hasLocalStorage()) {
    try {
      window.localStorage.removeItem(key)
      return true
    } catch {
      return false
    }
  }
  return false
}
