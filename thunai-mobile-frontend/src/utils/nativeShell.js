import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SplashScreen } from '@capacitor/splash-screen'
import { Browser } from '@capacitor/browser'

let _splashHidden = false

export async function initNativeShell() {
  if (!Capacitor.isNativePlatform()) return
  try {
    await StatusBar.setOverlaysWebView({ overlay: false })
    await StatusBar.setStyle({ style: Style.Dark })
    await StatusBar.setBackgroundColor({ color: '#0f766e' })
  } catch {
    // Non-fatal if plugin unavailable on device/test environment
  }
}

export async function hideSplashScreen() {
  if (_splashHidden) return
  _splashHidden = true
  if (!Capacitor.isNativePlatform()) return
  try {
    await SplashScreen.hide({ fadeOutDuration: 200 })
  } catch {
    // Non-fatal
  }
}

export async function openExternalUrl(url) {
  if (!url) return false
  try {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({ url })
      return true
    }
  } catch {
    // Fall back to window.open below
  }

  try {
    await Browser.open({ url })
    return true
  } catch {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer')
      return true
    }
  }
  return false
}
