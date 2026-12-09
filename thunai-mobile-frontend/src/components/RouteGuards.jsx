import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import Button from './Button.jsx'
import ErrorState from './ErrorState.jsx'
import Spinner from './Spinner.jsx'

export function ProtectedRoute({ children }) {
  const { user, token, loading, sessionError, restoreSession, logout } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-muted flex items-center justify-center p-6">
        <Spinner size="lg" message="Checking your session…" />
      </div>
    )
  }

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-surface-muted flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-full max-w-md space-y-4">
          <ErrorState
            title="Could not verify your session"
            message={sessionError || 'The server could not be reached. Tap below to try again.'}
            onRetry={restoreSession}
            retryLabel="Retry"
          />
          <Button variant="secondary" fullWidth onClick={logout}>
            Log out and sign in again
          </Button>
        </div>
      </div>
    )
  }

  return children
}

export function PublicOnlyRoute({ children }) {
  const { user, token, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-muted flex items-center justify-center p-6">
        <Spinner size="lg" message="Checking your session…" />
      </div>
    )
  }

  if (token && user) {
    return <Navigate to="/today" replace />
  }

  return children
}
