import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import pkg from '../../package.json'
import { GlobalStatusBanners } from '../components/AppLayout.jsx'
import Banner from '../components/Banner.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import ScreenHeader from '../components/ScreenHeader.jsx'
import TextField from '../components/TextField.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useElderMode } from '../context/ElderModeContext.jsx'
import { changePassword, deleteAccount, logoutAllDevices } from '../services/account.js'
import { getAppConfig } from '../services/api.js'
import { get as getProfile, update as updateProfile } from '../services/profile.js'
import { openExternalUrl } from '../utils/nativeShell.js'
import {
  buildProfilePayload,
  createInitialProfileForm,
  GENDER_OPTIONS,
  LANGUAGE_OPTIONS,
  validateChangePasswordForm,
  validateProfileForm,
} from '../utils/profileValidation.js'

function DeleteAccountModal({ open, loading, error, onConfirm, onCancel }) {
  const [password, setPassword] = useState('')

  useEffect(() => {
    if (!open) setPassword('')
  }, [open])

  if (!open) return null

  function handleSubmit(evt) {
    evt.preventDefault()
    if (loading || !password) return
    onConfirm(password)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60"
      onClick={() => {
        if (!loading) onCancel?.()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        onClick={(evt) => evt.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-t-3xl px-6 pt-5 pb-6 pb-safe shadow-2xl space-y-4"
      >
        <div className="w-12 h-1.5 rounded-full bg-slate-300 mx-auto" aria-hidden="true" />
        <h2 id="delete-account-title" className="text-xl font-bold text-red-700">
          Delete your account permanently?
        </h2>
        <p className="text-base text-slate-700 leading-relaxed">
          This permanently deletes your profile, medicines, dose history, trusted contacts,
          alert logs, and wellness tips. This cannot be undone.
        </p>

        {error && <Banner tone="error" message={error} />}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <TextField
            label="Enter your password to confirm"
            name="deletePassword"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            placeholder="Your password"
            showPasswordToggle
            required
          />

          <div className="space-y-3">
            <Button
              type="submit"
              variant="danger"
              fullWidth
              size="lg"
              loading={loading}
              disabled={loading || !password}
            >
              {loading ? 'Deleting…' : 'Permanently Delete'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              disabled={loading}
              onClick={onCancel}
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const { user, logout, updateSession, updateUser } = useAuth()
  const { elderMode, setElderMode } = useElderMode()
  const navigate = useNavigate()
  const { webUrl } = getAppConfig()

  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Profile form state
  const [profileForm, setProfileForm] = useState(() => createInitialProfileForm(user))
  const [profileErrors, setProfileErrors] = useState({})
  const [profileServerError, setProfileServerError] = useState('')
  const [profileServerDetails, setProfileServerDetails] = useState([])
  const [profileSuccess, setProfileSuccess] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const savingProfileRef = useRef(false)
  const profileDirtyRef = useRef(false)

  // Display sync state
  const [displayNotice, setDisplayNotice] = useState({ tone: 'info', message: '' })
  const [savingDisplay, setSavingDisplay] = useState(false)

  // Security: change password
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [pwErrors, setPwErrors] = useState({})
  const [pwBanner, setPwBanner] = useState({ tone: 'info', message: '' })
  const [changingPw, setChangingPw] = useState(false)

  // Security: sessions & logout
  const [sessionBanner, setSessionBanner] = useState({ tone: 'info', message: '' })
  const [loggingOutAll, setLoggingOutAll] = useState(false)
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  // Legal links feedback
  const [legalNotice, setLegalNotice] = useState('')

  // Danger zone: delete account
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    let cancelled = false
    getProfile().then((res) => {
      if (cancelled || !mountedRef.current) return
      if (res?.ok && res.data?.user) {
        updateUser(res.data.user)
        if (!profileDirtyRef.current) {
          setProfileForm(createInitialProfileForm(res.data.user))
        }
        if (typeof res.data.user.elder_mode === 'boolean') {
          setElderMode(res.data.user.elder_mode)
        }
      }
    })
    return () => {
      cancelled = true
    }
  }, [setElderMode, updateUser])

  function handleProfileChange(evt) {
    const { name, value } = evt.target
    profileDirtyRef.current = true
    setProfileForm((prev) => ({ ...prev, [name]: value }))
    setProfileErrors((prev) => ({ ...prev, [name]: '' }))
    setProfileServerError('')
    setProfileServerDetails([])
    setProfileSuccess('')
  }

  async function handleSaveProfile(evt) {
    evt.preventDefault()
    if (savingProfileRef.current) return

    setProfileSuccess('')
    setProfileServerError('')
    setProfileServerDetails([])

    const clientErrors = validateProfileForm(profileForm)
    setProfileErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) return

    savingProfileRef.current = true
    setSavingProfile(true)

    try {
      const payload = {
        ...buildProfilePayload(profileForm),
        elder_mode: Boolean(elderMode),
      }
      const res = await updateProfile(payload)
      if (!mountedRef.current) return

      if (!res || !res.ok) {
        setProfileServerError(res?.error?.message || 'Could not save profile.')
        const details = Array.isArray(res?.error?.details) ? res.error.details : []
        setProfileServerDetails(details.filter((d) => typeof d === 'string' && d.trim()))
        return
      }

      profileDirtyRef.current = false
      if (res.data?.user) {
        updateUser(res.data.user)
        setProfileForm(createInitialProfileForm(res.data.user))
      }
      setProfileSuccess(res.message || 'Profile saved successfully.')
    } finally {
      savingProfileRef.current = false
      if (mountedRef.current) setSavingProfile(false)
    }
  }

  async function handleToggleElderMode() {
    if (savingDisplay) return
    const next = !elderMode
    setDisplayNotice({ tone: 'info', message: '' })
    await setElderMode(next)

    setSavingDisplay(true)
    const res = await updateProfile({ elder_mode: next })
    if (!mountedRef.current) return
    setSavingDisplay(false)

    if (res.ok && res.data?.user) {
      updateUser(res.data.user)
      setDisplayNotice({
        tone: 'success',
        message: next ? 'Elder Mode enabled and saved.' : 'Elder Mode turned off and saved.',
      })
    } else if (!res.ok) {
      setDisplayNotice({
        tone: 'error',
        message: res.error?.message || 'Saved on this device, but could not sync Elder Mode to server.',
      })
    }
  }

  async function handleLanguageChange(evt) {
    const nextLang = evt.target.value
    setProfileForm((prev) => ({ ...prev, language: nextLang }))
    setDisplayNotice({ tone: 'info', message: '' })

    setSavingDisplay(true)
    const res = await updateProfile({ language: nextLang })
    if (!mountedRef.current) return
    setSavingDisplay(false)

    if (res.ok && res.data?.user) {
      updateUser(res.data.user)
      setDisplayNotice({ tone: 'success', message: 'Language preference saved.' })
    } else if (!res.ok) {
      setDisplayNotice({
        tone: 'error',
        message: res.error?.message || 'Could not save language preference.',
      })
    }
  }

  async function handleChangePassword(evt) {
    evt.preventDefault()
    if (changingPw) return

    setPwBanner({ tone: 'info', message: '' })
    const clientErrors = validateChangePasswordForm({ currentPassword, newPassword })
    setPwErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) return

    setChangingPw(true)
    const res = await changePassword(currentPassword, newPassword)
    if (!mountedRef.current) return
    setChangingPw(false)

    if (!res.ok) {
      setPwBanner({
        tone: 'error',
        message: res.error?.message || 'Could not change password.',
      })
      return
    }

    if (res.data?.token) {
      await updateSession(res.data.token, res.data.user || user)
    }
    setCurrentPassword('')
    setNewPassword('')
    setPwBanner({
      tone: 'success',
      message: res.message || 'Password updated. Other devices have been signed out.',
    })
  }

  async function handleLogoutAll() {
    if (loggingOutAll) return
    setSessionBanner({ tone: 'info', message: '' })
    setLoggingOutAll(true)

    const res = await logoutAllDevices()
    if (!mountedRef.current) return
    setLoggingOutAll(false)

    if (!res.ok) {
      setSessionBanner({
        tone: 'error',
        message: res.error?.message || 'Could not sign out other devices.',
      })
      return
    }

    if (res.data?.token) {
      await updateSession(res.data.token, res.data.user || user)
    }
    setSessionBanner({
      tone: 'success',
      message: res.message || 'Signed out of all other devices.',
    })
  }

  async function handleConfirmLogout() {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      if (mountedRef.current) {
        setLoggingOut(false)
        setConfirmLogoutOpen(false)
      }
    }
  }

  async function handleOpenLegal(path) {
    setLegalNotice('')
    if (!webUrl) {
      setLegalNotice('Web URL is not configured (VITE_WEB_URL) to open legal pages.')
      return
    }
    await openExternalUrl(`${webUrl}${path}`)
  }

  async function handleConfirmDeleteAccount(password) {
    if (deletingAccount) return
    setDeletingAccount(true)
    setDeleteError('')

    const res = await deleteAccount(password)
    if (!mountedRef.current) return

    if (!res.ok) {
      setDeletingAccount(false)
      setDeleteError(res.error?.message || 'Could not delete account.')
      return
    }

    setDeletingAccount(false)
    setDeleteModalOpen(false)
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-surface-muted flex flex-col">
      <ScreenHeader
        title="Settings"
        subtitle="Profile, display & security"
        onBack={() => navigate('/more')}
      />

      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-10 pb-safe pl-safe pr-safe space-y-5">
        <GlobalStatusBanners />

        {/* Profile */}
        <Card title="Profile">
          <div className="space-y-4">
            {profileServerError && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-red-50 border-2 border-red-300 text-red-900 space-y-1.5"
              >
                <p className="text-base font-bold">{profileServerError}</p>
                {profileServerDetails.length > 0 && (
                  <ul className="list-disc pl-5 space-y-0.5 text-sm">
                    {profileServerDetails.map((item, idx) => (
                      <li key={`${idx}-${item}`}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {profileSuccess && <Banner tone="success" message={profileSuccess} />}

            <div>
              <p className="text-sm font-semibold text-slate-600 mb-1">Email (cannot be changed)</p>
              <div className="px-4 py-3 rounded-2xl bg-slate-100 border border-slate-200 text-base text-slate-700 break-all">
                {user?.email || '—'}
              </div>
            </div>

            <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
              <TextField
                label="Full Name"
                name="name"
                value={profileForm.name}
                onChange={handleProfileChange}
                error={profileErrors.name}
                disabled={savingProfile}
                required
              />

              <TextField
                label="Phone (optional)"
                name="phone"
                type="tel"
                inputMode="tel"
                value={profileForm.phone}
                onChange={handleProfileChange}
                placeholder="+919876543210"
                error={profileErrors.phone}
                disabled={savingProfile}
              />

              <TextField
                label="Age (optional)"
                name="age"
                type="number"
                inputMode="numeric"
                min="1"
                max="120"
                value={profileForm.age}
                onChange={handleProfileChange}
                error={profileErrors.age}
                disabled={savingProfile}
              />

              <div className="space-y-1.5">
                <label htmlFor="profile-gender" className="block text-base font-semibold text-slate-900">
                  Gender (optional)
                </label>
                <select
                  id="profile-gender"
                  name="gender"
                  value={profileForm.gender}
                  onChange={handleProfileChange}
                  disabled={savingProfile}
                  className="w-full min-h-[52px] px-4 py-3 text-base rounded-2xl border-2 border-slate-300 bg-white text-slate-900"
                >
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g.value || 'empty'} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>

              <Button type="submit" fullWidth size="lg" loading={savingProfile} disabled={savingProfile}>
                {savingProfile ? 'Saving…' : 'Save Profile'}
              </Button>
            </form>
          </div>
        </Card>

        {/* Display */}
        <Card title="Display">
          <div className="space-y-4">
            {displayNotice.message && (
              <Banner tone={displayNotice.tone} message={displayNotice.message} />
            )}

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p id="settings-elder-label" className="text-base font-bold text-slate-900">
                  Elder Mode
                </p>
                <p id="settings-elder-desc" className="text-sm text-slate-600">
                  Larger text, higher contrast, and extra spacing.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={elderMode}
                aria-labelledby="settings-elder-label"
                aria-describedby="settings-elder-desc"
                disabled={savingDisplay}
                onClick={handleToggleElderMode}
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

            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <label htmlFor="settings-language" className="block text-base font-semibold text-slate-900">
                Language Preference
              </label>
              <select
                id="settings-language"
                name="language"
                value={profileForm.language}
                onChange={handleLanguageChange}
                disabled={savingDisplay}
                className="w-full min-h-[52px] px-4 py-3 text-base rounded-2xl border-2 border-slate-300 bg-white text-slate-900"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        {/* Security */}
        <Card title="Security">
          <div className="space-y-5">
            <form onSubmit={handleChangePassword} noValidate className="space-y-4">
              <h3 className="text-base font-bold text-slate-900">Change Password</h3>
              {pwBanner.message && <Banner tone={pwBanner.tone} message={pwBanner.message} />}

              <TextField
                label="Current Password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value)
                  setPwErrors((p) => ({ ...p, currentPassword: '' }))
                  setPwBanner({ tone: 'info', message: '' })
                }}
                error={pwErrors.currentPassword}
                disabled={changingPw}
                showPasswordToggle
                required
              />

              <TextField
                label="New Password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  setPwErrors((p) => ({ ...p, newPassword: '' }))
                  setPwBanner({ tone: 'info', message: '' })
                }}
                placeholder="Min 8 chars, 1 letter, 1 number"
                error={pwErrors.newPassword}
                disabled={changingPw}
                showPasswordToggle
                required
              />

              <Button type="submit" fullWidth size="md" loading={changingPw} disabled={changingPw}>
                {changingPw ? 'Updating…' : 'Update password'}
              </Button>
            </form>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              {sessionBanner.message && (
                <Banner tone={sessionBanner.tone} message={sessionBanner.message} />
              )}
              <Button
                variant="secondary"
                fullWidth
                size="md"
                loading={loggingOutAll}
                disabled={loggingOutAll}
                onClick={handleLogoutAll}
              >
                {loggingOutAll ? 'Signing out…' : 'Log out of all devices'}
              </Button>

              <Button
                variant="secondary"
                fullWidth
                size="md"
                onClick={() => setConfirmLogoutOpen(true)}
              >
                Log out
              </Button>
            </div>
          </div>
        </Card>

        {/* Privacy */}
        <Card title="Privacy">
          <div className="space-y-3">
            {legalNotice && <Banner tone="warning" message={legalNotice} />}
            <Button
              variant="secondary"
              fullWidth
              size="md"
              onClick={() => handleOpenLegal('/privacy')}
            >
              Privacy Policy
            </Button>
            <Button
              variant="secondary"
              fullWidth
              size="md"
              onClick={() => handleOpenLegal('/terms')}
            >
              Terms of Service
            </Button>
          </div>
        </Card>

        {/* Danger Zone */}
        <Card title="Danger Zone" className="border-red-300 bg-red-50/40">
          <div className="space-y-3">
            <p className="text-sm text-slate-700 leading-relaxed">
              Permanently delete your THUNAI account and all health records. This cannot be undone.
            </p>
            <Button
              variant="danger"
              fullWidth
              size="lg"
              onClick={() => {
                setDeleteError('')
                setDeleteModalOpen(true)
              }}
            >
              Delete my account
            </Button>
          </div>
        </Card>

        {/* About */}
        <Card title="About">
          <div className="flex items-center justify-between text-base text-slate-700">
            <span>App version</span>
            <span className="font-semibold text-slate-900">v{pkg.version}</span>
          </div>
        </Card>
      </main>

      <ConfirmDialog
        open={confirmLogoutOpen}
        title="Log out of THUNAI?"
        message="You will need to sign in again with your email and password."
        confirmLabel="Log out"
        cancelLabel="Stay signed in"
        confirmVariant="danger"
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmLogoutOpen(false)}
      />

      <DeleteAccountModal
        open={deleteModalOpen}
        loading={deletingAccount}
        error={deleteError}
        onConfirm={handleConfirmDeleteAccount}
        onCancel={() => {
          if (!deletingAccount) setDeleteModalOpen(false)
        }}
      />
    </div>
  )
}
