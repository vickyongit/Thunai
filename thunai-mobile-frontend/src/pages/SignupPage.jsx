import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Banner from '../components/Banner.jsx'
import { GlobalStatusBanners } from '../components/AppLayout.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import TextField from '../components/TextField.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { getAppConfig } from '../services/api.js'
import { openExternalUrl } from '../utils/nativeShell.js'
import { validateSignupForm } from '../utils/validation.js'

export default function SignupPage() {
  const { signup } = useAuth()
  const navigate = useNavigate()
  const { webUrl } = getAppConfig()

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    termsAccepted: false,
  })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [linkNotice, setLinkNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function handleChange(evt) {
    const { name, value, type, checked } = evt.target
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setErrors((prev) => ({ ...prev, [name]: '' }))
    setServerError('')
  }

  async function handleOpenLegal(path) {
    setLinkNotice('')
    if (!webUrl) {
      setLinkNotice('Web URL is not configured (VITE_WEB_URL) to open legal pages.')
      return
    }
    await openExternalUrl(`${webUrl}${path}`)
  }

  async function handleSubmit(evt) {
    evt.preventDefault()
    setServerError('')
    const validationErrors = validateSignupForm(form)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) return

    setSubmitting(true)
    const result = await signup(form.name, form.email, form.password, form.termsAccepted)
    setSubmitting(false)

    if (!result.ok) {
      setServerError(result.error || 'Sign up failed. Please try again.')
      return
    }

    navigate('/today', { replace: true })
  }

  return (
    <div className="min-h-screen bg-surface-muted flex flex-col justify-center px-4 py-8 pt-safe pb-safe pl-safe pr-safe">
      <div className="w-full max-w-md mx-auto space-y-5">
        <div className="text-center space-y-1">
          <h1 className="text-3xl font-bold text-slate-900">Create account</h1>
          <p className="text-base text-slate-600">Set up THUNAI for you or your loved one</p>
        </div>

        <GlobalStatusBanners />

        {serverError && <Banner tone="error" message={serverError} />}
        {linkNotice && <Banner tone="warning" message={linkNotice} />}

        <Card>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <TextField
              label="Full Name"
              name="name"
              type="text"
              autoComplete="name"
              value={form.name}
              onChange={handleChange}
              placeholder="e.g. Lakshmi Narayanan"
              error={errors.name}
              disabled={submitting}
              required
            />

            <TextField
              label="Email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              placeholder="you@example.com"
              error={errors.email}
              disabled={submitting}
              required
            />

            <TextField
              label="Password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={handleChange}
              placeholder="At least 8 chars, 1 letter, 1 number"
              helperText="Use 8 or more characters with a letter and a number."
              error={errors.password}
              disabled={submitting}
              showPasswordToggle
              required
            />

            <div className="space-y-1.5">
              <div className="flex items-start gap-3">
                <input
                  id="termsAccepted"
                  name="termsAccepted"
                  type="checkbox"
                  checked={form.termsAccepted}
                  onChange={handleChange}
                  disabled={submitting}
                  aria-invalid={errors.termsAccepted ? 'true' : undefined}
                  aria-describedby={errors.termsAccepted ? 'termsAccepted-error' : undefined}
                  className="mt-1 h-7 w-7 min-w-[28px] rounded border-2 border-slate-400 text-primary-700 accent-primary-700 cursor-pointer"
                />
                <label htmlFor="termsAccepted" className="text-sm text-slate-800 leading-relaxed cursor-pointer">
                  I agree to the{' '}
                  <a
                    href={webUrl ? `${webUrl}/terms` : '#terms'}
                    onClick={(evt) => {
                      evt.preventDefault()
                      handleOpenLegal('/terms')
                    }}
                    className="inline-flex items-center min-h-[44px] font-bold text-primary-700 underline underline-offset-4"
                  >
                    Terms of Service
                  </a>{' '}
                  and{' '}
                  <a
                    href={webUrl ? `${webUrl}/privacy` : '#privacy'}
                    onClick={(evt) => {
                      evt.preventDefault()
                      handleOpenLegal('/privacy')
                    }}
                    className="inline-flex items-center min-h-[44px] font-bold text-primary-700 underline underline-offset-4"
                  >
                    Privacy Policy
                  </a>
                  .
                </label>
              </div>
              {errors.termsAccepted && (
                <p id="termsAccepted-error" role="alert" className="text-sm font-medium text-red-700">
                  {errors.termsAccepted}
                </p>
              )}
            </div>

            <Button type="submit" fullWidth size="lg" loading={submitting}>
              {submitting ? 'Creating account…' : 'Create account'}
            </Button>
          </form>
        </Card>

        <p className="text-center text-base text-slate-700">
          Already have an account?{' '}
          <Link
            to="/login"
            className="inline-flex items-center min-h-[48px] px-2 font-bold text-primary-700 underline underline-offset-4"
          >
            Log in
          </Link>
        </p>
      </div>
    </div>
  )
}
