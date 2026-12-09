import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Banner from '../components/Banner.jsx'
import { GlobalStatusBanners } from '../components/AppLayout.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import TextField from '../components/TextField.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { validateLoginForm } from '../utils/validation.js'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function handleChange(evt) {
    const { name, value } = evt.target
    setForm((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => ({ ...prev, [name]: '' }))
    setServerError('')
  }

  async function handleSubmit(evt) {
    evt.preventDefault()
    setServerError('')
    const validationErrors = validateLoginForm(form)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) return

    setSubmitting(true)
    const result = await login(form.email, form.password)
    setSubmitting(false)

    if (!result.ok) {
      setServerError(result.error || 'Login failed. Please try again.')
      return
    }

    navigate('/today', { replace: true })
  }

  return (
    <div className="min-h-screen bg-surface-muted flex flex-col justify-center px-4 py-8 pt-safe pb-safe pl-safe pr-safe">
      <div className="w-full max-w-md mx-auto space-y-5">
        <div className="text-center space-y-2">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-primary-700 text-white items-center justify-center shadow-sm" aria-hidden="true">
            <svg className="w-9 h-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z" />
              <path strokeLinecap="round" d="M12 8v6M9 11h6" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Welcome back</h1>
          <p className="text-base text-slate-600">Sign in to your THUNAI companion</p>
        </div>

        <GlobalStatusBanners />

        {serverError && <Banner tone="error" message={serverError} />}

        <Card>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
              autoComplete="current-password"
              value={form.password}
              onChange={handleChange}
              placeholder="Enter your password"
              error={errors.password}
              disabled={submitting}
              showPasswordToggle
              required
            />

            <Button type="submit" fullWidth size="lg" loading={submitting}>
              {submitting ? 'Logging in…' : 'Log in'}
            </Button>
          </form>
        </Card>

        <p className="text-center text-base text-slate-700">
          New to THUNAI?{' '}
          <Link
            to="/signup"
            className="inline-flex items-center min-h-[48px] px-2 font-bold text-primary-700 underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  )
}
