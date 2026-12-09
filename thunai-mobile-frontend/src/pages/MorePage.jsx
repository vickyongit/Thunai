import React, { useState } from 'react'
import pkg from '../../package.json'
import AppLayout from '../components/AppLayout.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useElderMode } from '../context/ElderModeContext.jsx'

export default function MorePage() {
  const { user, logout } = useAuth()
  const { elderMode, toggleElderMode } = useElderMode()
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
    <AppLayout title="More" subtitle="Account & display settings">
      <Card title="Account">
        <div className="space-y-1">
          <p className="text-lg font-bold text-slate-900">{user?.name || 'THUNAI User'}</p>
          <p className="text-base text-slate-600 break-all">{user?.email || ''}</p>
        </div>
      </Card>

      <Card title="Display & Accessibility">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p id="elder-mode-label" className="text-base font-bold text-slate-900">
              Elder Mode
            </p>
            <p id="elder-mode-desc" className="text-sm text-slate-600">
              Larger text, stronger contrast, and wider touch spacing.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={elderMode}
            aria-labelledby="elder-mode-label"
            aria-describedby="elder-mode-desc"
            onClick={toggleElderMode}
            className={`relative inline-flex items-center h-9 w-16 min-w-[64px] min-h-[48px] px-1 rounded-full transition-colors ${
              elderMode ? 'bg-primary-700' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-7 w-7 rounded-full bg-white shadow transform transition-transform ${
                elderMode ? 'translate-x-7' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </Card>

      <Card title="About">
        <div className="flex items-center justify-between text-base text-slate-700">
          <span>App version</span>
          <span className="font-semibold text-slate-900">v{pkg.version}</span>
        </div>
      </Card>

      <div className="pt-2">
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
