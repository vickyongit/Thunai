import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { getItem, setItem } from '../services/storage.js'

const ELDER_MODE_KEY = 'thunai_elder_mode'

const ElderModeContext = createContext(null)

export function ElderModeProvider({ children }) {
  const [elderMode, setElderModeState] = useState(false)

  useEffect(() => {
    let cancelled = false
    getItem(ELDER_MODE_KEY).then((val) => {
      if (cancelled) return
      const enabled = val === 'true'
      setElderModeState(enabled)
      document.documentElement.classList.toggle('elder-mode', enabled)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const setElderMode = useCallback(async (enabled) => {
    const next = Boolean(enabled)
    setElderModeState(next)
    document.documentElement.classList.toggle('elder-mode', next)
    await setItem(ELDER_MODE_KEY, next ? 'true' : 'false')
  }, [])

  const toggleElderMode = useCallback(async () => {
    await setElderMode(!elderMode)
  }, [elderMode, setElderMode])

  return (
    <ElderModeContext.Provider value={{ elderMode, setElderMode, toggleElderMode }}>
      {children}
    </ElderModeContext.Provider>
  )
}

export function useElderMode() {
  const ctx = useContext(ElderModeContext)
  if (!ctx) throw new Error('useElderMode must be used within ElderModeProvider')
  return ctx
}
