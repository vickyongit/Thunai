import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { createBackButtonHandler } from '../utils/backButton.js'

export function useAndroidBackButton(showToast) {
  const location = useLocation()
  const navigate = useNavigate()
  const pathnameRef = useRef(location.pathname)

  useEffect(() => {
    pathnameRef.current = location.pathname
  }, [location.pathname])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined

    const handleBack = createBackButtonHandler({
      getPathname: () => pathnameRef.current,
      canGoBack: () => window.history.length > 1,
      goBack: () => navigate(-1),
      exitApp: () => CapacitorApp.exitApp(),
      showToast,
    })

    let listenerHandle = null
    let cancelled = false

    CapacitorApp.addListener('backButton', (event) => {
      handleBack(event)
    }).then((handle) => {
      if (cancelled) {
        handle.remove()
      } else {
        listenerHandle = handle
      }
    }).catch(() => {})

    return () => {
      cancelled = true
      if (listenerHandle) {
        listenerHandle.remove()
      }
    }
  }, [navigate, showToast])
}
