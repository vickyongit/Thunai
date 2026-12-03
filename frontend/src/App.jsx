import React, { useEffect } from 'react'
import { Routes, Route, useNavigate } from 'react-router-dom'
import { AppProvider } from './context/AppContext.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { API_CONFIG_ERROR, registerLogoutCallback } from './services/api.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import PublicOnlyRoute from './components/PublicOnlyRoute.jsx'
import Navbar from './components/Navbar.jsx'
import Footer from './components/Footer.jsx'
import HomePage from './pages/HomePage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import SignupPage from './pages/SignupPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import ContactsPage from './pages/ContactsPage.jsx'
import MedicinesPage from './pages/MedicinesPage.jsx'
import ReportsPage from './pages/ReportsPage.jsx'
import AlertsPage from './pages/AlertsPage.jsx'
import CoachPage from './pages/CoachPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import PrivacyPage from './pages/PrivacyPage.jsx'
import TermsPage from './pages/TermsPage.jsx'

function AppRoutes() {
  const navigate = useNavigate()

  useEffect(() => {
    // Wire up api.js to call logout + redirect on any 401
    registerLogoutCallback(() => {
      // The actual state clearing is in AuthContext logout;
      // we redirect here because navigate is available in this component.
      // AuthContext logout is triggered by the 401 flow in AuthContext itself.
      navigate('/login', { replace: true })
    })
  }, [navigate])

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <Navbar />
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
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
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contacts"
            element={
              <ProtectedRoute>
                <ContactsPage />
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
            path="/reports"
            element={
              <ProtectedRoute>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/alerts"
            element={
              <ProtectedRoute>
                <AlertsPage />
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
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <Footer />
    </div>
  )
}

function ConfigErrorScreen({ message }) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div
        role="alert"
        className="max-w-lg w-full bg-white rounded-2xl shadow-sm border border-red-200 p-8 space-y-4"
      >
        <div className="text-sm font-semibold uppercase tracking-wide text-red-600">
          Configuration Error
        </div>
        <h1 className="text-2xl font-bold text-gray-900">
          Thunai API URL is not configured
        </h1>
        <p className="text-gray-700 leading-relaxed">{message}</p>
        <p className="text-sm text-gray-500">
          If you are the site administrator, check the <code className="bg-gray-100 px-1.5 py-0.5 rounded">VITE_API_URL</code> environment setting and trigger a fresh build.
        </p>
      </div>
    </div>
  )
}

function App() {
  if (API_CONFIG_ERROR) {
    return <ConfigErrorScreen message={API_CONFIG_ERROR} />
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
