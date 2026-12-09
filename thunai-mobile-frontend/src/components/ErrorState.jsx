import React from 'react'
import Button from './Button.jsx'

export default function ErrorState({
  title = 'Something went wrong',
  message = 'Unable to load this screen right now.',
  onRetry = null,
  retryLabel = 'Try again',
  className = '',
}) {
  return (
    <div
      role="alert"
      className={`elder-card bg-red-50 rounded-2xl border-2 border-red-200 p-6 text-center flex flex-col items-center gap-3 ${className}`}
    >
      <div
        className="w-14 h-14 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center"
        aria-hidden="true"
      >
        <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" d="M12 8v5M12 16.5h.01" />
        </svg>
      </div>
      <h2 className="text-xl font-bold text-slate-900">{title}</h2>
      <p className="text-base text-slate-700 max-w-sm leading-relaxed">{message}</p>
      {onRetry && (
        <Button variant="primary" onClick={onRetry} className="mt-2">
          {retryLabel}
        </Button>
      )}
    </div>
  )
}
