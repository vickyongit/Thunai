import React, { useId, useState } from 'react'

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.58 10.58a2 2 0 002.83 2.83M9.88 4.24A10.94 10.94 0 0112 4c5 0 9.27 3.11 11 7.5a11.82 11.82 0 01-2.17 3.36M6.61 6.61A11.84 11.84 0 001 11.5C2.73 15.89 7 19 12 19a10.9 10.9 0 004.76-1.08" />
      </svg>
    )
  }
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export default function TextField({
  label,
  id,
  name,
  type = 'text',
  value,
  onChange,
  placeholder = '',
  error = '',
  helperText = '',
  autoComplete,
  inputMode,
  disabled = false,
  required = false,
  showPasswordToggle = false,
  className = '',
  ...rest
}) {
  const generatedId = useId()
  const fieldId = id || generatedId
  const errorId = `${fieldId}-error`
  const helperId = `${fieldId}-helper`
  const [showPassword, setShowPassword] = useState(false)

  const isPasswordField = type === 'password'
  const effectiveType = isPasswordField && showPassword ? 'text' : type
  const hasPasswordToggle = isPasswordField || showPasswordToggle

  const describedBy = []
  if (error) describedBy.push(errorId)
  else if (helperText) describedBy.push(helperId)

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label htmlFor={fieldId} className="block text-base font-semibold text-slate-900">
          {label}
          {required && <span className="text-red-700 ml-1" aria-hidden="true">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        <input
          id={fieldId}
          name={name}
          type={effectiveType}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          disabled={disabled}
          required={required}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy.length ? describedBy.join(' ') : undefined}
          className={`w-full min-h-[52px] px-4 py-3 text-base rounded-2xl border-2 bg-white text-slate-900 placeholder:text-slate-400 transition-colors disabled:bg-slate-100 disabled:text-slate-500 ${
            hasPasswordToggle ? 'pr-14' : ''
          } ${
            error
              ? 'border-red-600 bg-red-50/40'
              : 'border-slate-300 focus:border-primary-700'
          }`}
          {...rest}
        />

        {hasPasswordToggle && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={disabled}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            className="absolute right-1.5 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl text-slate-700 active:bg-slate-100"
          >
            <EyeIcon visible={showPassword} />
          </button>
        )}
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-sm text-slate-600">
          {helperText}
        </p>
      ) : null}
    </div>
  )
}
