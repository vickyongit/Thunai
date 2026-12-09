import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import pkg from '../../package.json'
import AppLayout from '../components/AppLayout.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { useAuth } from '../context/AuthContext.jsx'

export default function MorePage() {
  const { user, logout } = useAuth()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleConfirmLogout() {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
      setConfirmLogout(false)
    }
  }

  return (
    <AppLayout title="More" subtitle="Settings & account">
      <Card>
        <div className="space-y-1">
          <p className="text-xl font-bold text-slate-900">{user?.name || 'THUNAI User'}</p>
          <p className="text-base text-slate-600 break-all">{user?.email || ''}</p>
        </div>
      </Card>

      <Card title="Menu" className="p-2">
        <div className="divide-y divide-slate-100">
          <Link
            to="/settings"
            className="flex items-center justify-between gap-4 min-h-[60px] px-3 py-3 rounded-xl active:bg-slate-100 transition-colors"
          >
            <div>
              <p className="text-lg font-bold text-slate-900">Settings</p>
              <p className="text-sm text-slate-600">
                Profile, Elder Mode, language, security &amp; privacy
              </p>
            </div>
            <svg
              className="w-6 h-6 text-slate-500 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </Link>

          <Link
            to="/coach"
            className="flex items-center justify-between gap-4 min-h-[60px] px-3 py-3 rounded-xl active:bg-slate-100 transition-colors"
          >
            <div>
              <p className="text-lg font-bold text-slate-900">Coach</p>
              <p className="text-sm text-slate-600">
                Daily wellness tips &amp; healthy routines
              </p>
            </div>
            <svg
              className="w-6 h-6 text-slate-500 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </Link>

          <div className="flex items-center justify-between gap-4 min-h-[56px] px-3 py-3 text-slate-500">
            <div>
              <p className="text-base font-semibold">Alert History</p>
              <p className="text-sm">Coming in a later step</p>
            </div>
          </div>
        </div>
      </Card>

      <Card title="About">
        <div className="flex items-center justify-between text-base text-slate-700">
          <span>App version</span>
          <span className="font-semibold text-slate-900">v{pkg.version}</span>
        </div>
      </Card>

      <div className="pt-1">
        <Button
          variant="danger"
          fullWidth
          size="lg"
          onClick={() => setConfirmLogout(true)}
        >
          Log out
        </Button>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        title="Log out of THUNAI?"
        message="You will need to sign in again with your email and password."
        confirmLabel="Log out"
        cancelLabel="Stay signed in"
        confirmVariant="danger"
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </AppLayout>
  )
}
