import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiRequest, registerUnauthorizedHandler, TOKEN_KEY } from '../services/api.js'
import { getItem, removeItem, setItem } from '../services/storage.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState(null)

  const logout = useCallback(async () => {
    setUser(null)
    setToken(null)
    setSessionError(null)
    await removeItem(TOKEN_KEY)
  }, [])

  useEffect(() => {
    return registerUnauthorizedHandler(() => logout())
  }, [logout])

  const restoreSession = useCallback(async () => {
    setLoading(true)
    setSessionError(null)
    try {
      const storedToken = await getItem(TOKEN_KEY)
      if (!storedToken) {
        setToken(null)
        setUser(null)
        return
      }

      setToken(storedToken)
      const res = await apiRequest('/api/auth/me', {
        method: 'GET',
        token: storedToken,
        protectedCall: true,
      })

      if (res.ok && res.data?.user) {
        setUser(res.data.user)
        setToken(storedToken)
        return
      }

      if (res.status === 401) {
        await removeItem(TOKEN_KEY)
        setToken(null)
        setUser(null)
        return
      }

      // Network / server waking / offline error: keep stored token so user stays signed in when online
      setSessionError(res.error?.message || 'Unable to verify your session right now.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    restoreSession()
  }, [restoreSession])

  const login = useCallback(async (email, password) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: String(email || '').trim(), password },
      protectedCall: false,
      token: null,
    })

    if (!res.ok) {
      return { ok: false, error: res.error?.message || 'Login failed. Please try again.', status: res.status }
    }

    const nextToken = res.data?.token
    const nextUser = res.data?.user || null
    if (!nextToken || !nextUser) {
      return { ok: false, error: 'Unexpected response from server.', status: res.status }
    }

    await setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
    setUser(nextUser)
    setSessionError(null)
    return { ok: true, data: res.data }
  }, [])

  const signup = useCallback(async (name, email, password, termsAccepted = true) => {
    const res = await apiRequest('/api/auth/signup', {
      method: 'POST',
      body: {
        name: String(name || '').trim(),
        email: String(email || '').trim(),
        password,
        terms_accepted: Boolean(termsAccepted),
      },
      protectedCall: false,
      token: null,
    })

    if (!res.ok) {
      return { ok: false, error: res.error?.message || 'Sign up failed. Please try again.', status: res.status }
    }

    const nextToken = res.data?.token
    const nextUser = res.data?.user || null
    if (!nextToken || !nextUser) {
      return { ok: false, error: 'Unexpected response from server.', status: res.status }
    }

    await setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
    setUser(nextUser)
    setSessionError(null)
    return { ok: true, data: res.data }
  }, [])

  const updateSession = useCallback(async (newToken, nextUser = null) => {
    if (newToken) {
      await setItem(TOKEN_KEY, newToken)
      setToken(newToken)
    }
    if (nextUser) {
      setUser(nextUser)
    }
  }, [])

  const updateUser = useCallback((nextUser) => {
    setUser(nextUser)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        sessionError,
        login,
        signup,
        logout,
        restoreSession,
        updateSession,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
