import React, { createContext, useContext, useEffect, useState } from 'react'
import { Network } from '@capacitor/network'
import { checkIsOnline, subscribeServerStatus } from '../services/api.js'

const NetworkStatusContext = createContext(null)

export function NetworkStatusProvider({ children }) {
  const [isOnline, setIsOnline] = useState(true)
  const [serverStatus, setServerStatus] = useState('online')

  useEffect(() => {
    let cancelled = false
    let listenerHandle = null

    checkIsOnline().then((connected) => {
      if (!cancelled) setIsOnline(Boolean(connected))
    })

    try {
      Network.addListener('networkStatusChange', (status) => {
        if (!cancelled) setIsOnline(Boolean(status?.connected))
      }).then((handle) => {
        if (cancelled) handle.remove()
        else listenerHandle = handle
      }).catch(() => {})
    } catch {
      // Browser fallback handled below
    }

    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    const unsubscribeServer = subscribeServerStatus((next) => {
      if (!cancelled) setServerStatus(next)
    })

    return () => {
      cancelled = true
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      unsubscribeServer()
      if (listenerHandle) listenerHandle.remove()
    }
  }, [])

  return (
    <NetworkStatusContext.Provider value={{ isOnline, serverStatus }}>
      {children}
    </NetworkStatusContext.Provider>
  )
}

export function useNetworkStatus() {
  const ctx = useContext(NetworkStatusContext)
  if (!ctx) throw new Error('useNetworkStatus must be used within NetworkStatusProvider')
  return ctx
}
