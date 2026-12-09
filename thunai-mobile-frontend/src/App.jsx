import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import ConfigErrorScreen from './components/ConfigErrorScreen.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards.jsx'
import Toast from './components/Toast.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'
import { ElderModeProvider, useElderMode } from './context/ElderModeContext.jsx'
import { NetworkStatusProvider } from './context/NetworkStatusContext.jsx'
import { useAndroidBackButton } from './hooks/useAndroidBackButton.js'
import CoachPage from './pages/CoachPage.jsx'
import FamilyPage from './pages/FamilyPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import MedicinesPage from './pages/MedicinesPage.jsx'
import MorePage from './pages/MorePage.jsx'
import ReportsPage from './pages/ReportsPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import SignupPage from './pages/SignupPage.jsx'
import TodayPage from './pages/TodayPage.jsx'
import { getAppConfig } from './services/api.js'
import { hideSplashScreen } from './utils/nativeShell.js'

export function AppShellRoutes() {
  const { user, loading } = useAuth()
  const { setElderMode } = useElderMode()
  const [toastMessage, setToastMessage] = useState('')
  const toastTimerRef = useRef(null)

  useEffect(() => {
    if (typeof user?.elder_mode === 'boolean') {
      setElderMode(user.elder_mode)
    }
  }, [user?.elder_mode, setElderMode])

  const showToast = useCallback((msg) => {
    setToastMessage(msg)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('')
    }, 2000)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!loading) {
      hideSplashScreen()
    }
  }, [loading])

  useAndroidBackButton(showToast)

  return (
    <>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <LoginPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/signup"
          element={
            <PublicOnlyRoute>
              <SignupPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/today"
          element={
            <ProtectedRoute>
              <TodayPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/medicines"
          element={
            <ProtectedRoute>
              <MedicinesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/family"
          element={
            <ProtectedRoute>
              <FamilyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reports"
          element={
            <ProtectedRoute>
              <ReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/more"
          element={
            <ProtectedRoute>
              <MorePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coach"
          element={
            <ProtectedRoute>
              <CoachPage />
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<Navigate to="/today" replace />} />
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Routes>
      <Toast message={toastMessage} />
    </>
  )
}

export default function App() {
  const config = getAppConfig()

  if (config.error) {
    hideSplashScreen()
    return (
      <ErrorBoundary>
        <ConfigErrorScreen message={config.error} />
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <ElderModeProvider>
        <NetworkStatusProvider>
          <AuthProvider>
            <AppShellRoutes />
          </AuthProvider>
        </NetworkStatusProvider>
      </ElderModeProvider>
    </ErrorBoundary>
  )
}
