import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import {
  changePassword,
  logoutAllDevices,
  exportAccountData,
  deleteAccount,
} from '../services/accountService.js'

function DeleteConfirmDialog({ onConfirm, onCancel, loading, serverError }) {
  const [password, setPassword] = useState('')

  function handleSubmit(evt) {
    evt.preventDefault()
    onConfirm(password)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-2xl shadow-xl p-6 max-w-md w-full space-y-4">
        <h2 className="text-xl font-bold text-red-700">Delete your account?</h2>
        <p className="text-sm text-gray-700">
          This will permanently delete your profile, medicines, dose history, trusted contacts,
          alert logs, and wellness tips. This cannot be undone.
        </p>

        {serverError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1" htmlFor="delete-password">
              Confirm with your password
            </label>
            <input
              id="delete-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
              placeholder="Enter your password"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={loading || !password}
              className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-sm font-semibold rounded-lg transition"
            >
              {loading ? 'Deleting…' : 'Permanently Delete'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="flex-1 py-2.5 border border-gray-300 text-gray-700 text-sm rounded-lg hover:bg-gray-50 transition"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function SettingsPage() {
  const { updateToken, logout } = useAuth()
  const navigate = useNavigate()

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [pwErrors, setPwErrors] = useState({})
  const [pwStatus, setPwStatus] = useState(null)
  const [pwLoading, setPwLoading] = useState(false)

  // Sessions state
  const [logoutAllLoading, setLogoutAllLoading] = useState(false)
  const [sessionNotice, setSessionNotice] = useState(null)

  // Export state
  const [exportLoading, setExportLoading] = useState(false)
  const [exportNotice, setExportNotice] = useState(null)

  // Delete account state
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function validatePasswordForm() {
    const e = {}
    if (!currentPassword) e.current = 'Current password is required.'
    if (!newPassword) e.next = 'New password is required.'
    else if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(newPassword)) {
      e.next = 'Min 8 chars with at least 1 letter and 1 number.'
    }
    return e
  }

  async function handleChangePassword(evt) {
    evt.preventDefault()
    setPwStatus(null)
    const e = validatePasswordForm()
    setPwErrors(e)
    if (Object.keys(e).length > 0) return

    setPwLoading(true)
    try {
      const res = await changePassword(currentPassword, newPassword)
      if (res.data?.token) {
        updateToken(res.data.token, res.data.user || null)
      }
      setCurrentPassword('')
      setNewPassword('')
      setPwStatus({
        type: 'success',
        text: res.message || 'Password updated. Other devices have been signed out.',
      })
    } catch (err) {
      setPwStatus({ type: 'error', text: err.message || 'Could not change password.' })
    } finally {
      setPwLoading(false)
    }
  }

  async function handleLogoutAll() {
    setLogoutAllLoading(true)
    setSessionNotice(null)
    try {
      const res = await logoutAllDevices()
      if (res.data?.token) {
        updateToken(res.data.token, res.data.user || null)
      }
      setSessionNotice({
        type: 'success',
        text: res.message || 'Signed out of all other devices.',
      })
    } catch (err) {
      setSessionNotice({ type: 'error', text: err.message || 'Could not sign out other devices.' })
    } finally {
      setLogoutAllLoading(false)
    }
  }

  async function handleExport() {
    setExportLoading(true)
    setExportNotice(null)
    try {
      const json = await exportAccountData()
      const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'thunai-data-export.json'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setExportNotice({ type: 'success', text: 'Your data export has been downloaded.' })
    } catch (err) {
      setExportNotice({ type: 'error', text: err.message || 'Could not download data.' })
    } finally {
      setExportLoading(false)
    }
  }

  async function handleDeleteConfirm(password) {
    setDeleteLoading(true)
    setDeleteError('')
    try {
      await deleteAccount(password)
      setShowDeleteModal(false)
      logout()
      navigate('/', {
        replace: true,
        state: { notice: 'Your account and all data have been permanently deleted.' },
      })
    } catch (err) {
      setDeleteError(err.message || 'Could not delete account.')
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Account &amp; Privacy Settings</h1>
        <p className="text-sm text-gray-600 mt-1">
          Manage your password, active sessions, and personal data.
        </p>
      </div>

      {/* Change Password */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Change Password</h2>

        {pwStatus && (
          <div
            role="status"
            className={`p-3 rounded-lg text-sm border ${
              pwStatus.type === 'success'
                ? 'bg-green-50 border-green-200 text-green-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {pwStatus.text}
          </div>
        )}

        <form onSubmit={handleChangePassword} noValidate className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1" htmlFor="current-password">
              Current Password
            </label>
            <div className="relative">
              <input
                id="current-password"
                type={showCurrent ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value)
                  setPwErrors((p) => ({ ...p, current: '' }))
                }}
                disabled={pwLoading}
                className={`w-full px-3 py-2.5 pr-11 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                  pwErrors.current ? 'border-red-400 bg-red-50' : 'border-gray-300'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowCurrent((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm"
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
              >
                {showCurrent ? '🙈' : '👁️'}
              </button>
            </div>
            {pwErrors.current && <p className="mt-1 text-xs text-red-700">{pwErrors.current}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-800 mb-1" htmlFor="new-password">
              New Password
            </label>
            <div className="relative">
              <input
                id="new-password"
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  setPwErrors((p) => ({ ...p, next: '' }))
                }}
                disabled={pwLoading}
                placeholder="Min 8 chars, 1 letter, 1 number"
                className={`w-full px-3 py-2.5 pr-11 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                  pwErrors.next ? 'border-red-400 bg-red-50' : 'border-gray-300'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowNew((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm"
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
              >
                {showNew ? '🙈' : '👁️'}
              </button>
            </div>
            {pwErrors.next && <p className="mt-1 text-xs text-red-700">{pwErrors.next}</p>}
          </div>

          <button
            type="submit"
            disabled={pwLoading}
            className="px-5 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:bg-primary-300 text-white text-sm font-semibold rounded-lg transition"
          >
            {pwLoading ? 'Updating…' : 'Update password'}
          </button>
        </form>
      </section>

      {/* Active Sessions */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Active Sessions</h2>
        <p className="text-sm text-gray-600">
          Sign out of every other browser or device while keeping this session signed in.
        </p>
        {sessionNotice && (
          <div
            role="status"
            className={`p-3 rounded-lg text-sm border ${
              sessionNotice.type === 'success'
                ? 'bg-green-50 border-green-200 text-green-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {sessionNotice.text}
          </div>
        )}
        <button
          onClick={handleLogoutAll}
          disabled={logoutAllLoading}
          className="px-5 py-2.5 border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-800 text-sm font-semibold rounded-lg transition"
        >
          {logoutAllLoading ? 'Signing out…' : 'Sign out of all devices'}
        </button>
      </section>

      {/* Download Data */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Your Data</h2>
        <p className="text-sm text-gray-600">
          Download a JSON copy of your profile, medicines, dose history, trusted contacts,
          alert logs, and daily coach tips (up to 3 exports per day).
        </p>
        {exportNotice && (
          <div
            role="status"
            className={`p-3 rounded-lg text-sm border ${
              exportNotice.type === 'success'
                ? 'bg-green-50 border-green-200 text-green-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {exportNotice.text}
          </div>
        )}
        <button
          onClick={handleExport}
          disabled={exportLoading}
          className="px-5 py-2.5 bg-gray-900 hover:bg-gray-800 disabled:bg-gray-400 text-white text-sm font-semibold rounded-lg transition"
        >
          {exportLoading ? 'Preparing download…' : 'Download my data'}
        </button>
      </section>

      {/* Danger Zone */}
      <section className="bg-red-50/40 rounded-2xl border border-red-300 p-6 space-y-3">
        <h2 className="text-lg font-bold text-red-800">Danger Zone</h2>
        <p className="text-sm text-red-900">
          Deleting your account permanently removes all of your data and cannot be reversed.
        </p>
        <button
          onClick={() => {
            setDeleteError('')
            setShowDeleteModal(true)
          }}
          className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-lg transition"
        >
          Delete my account
        </button>
      </section>

      {showDeleteModal && (
        <DeleteConfirmDialog
          onConfirm={handleDeleteConfirm}
          onCancel={() => setShowDeleteModal(false)}
          loading={deleteLoading}
          serverError={deleteError}
        />
      )}
    </div>
  )
}

export default SettingsPage
