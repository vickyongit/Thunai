import React from 'react'

const TONES = {
  info: {
    box: 'bg-primary-50 border-primary-200 text-primary-800',
    role: 'status',
  },
  warning: {
    box: 'bg-amber-50 border-amber-300 text-amber-900',
    role: 'status',
  },
  error: {
    box: 'bg-red-50 border-red-300 text-red-900',
    role: 'alert',
  },
  success: {
    box: 'bg-emerald-50 border-emerald-300 text-emerald-900',
    role: 'status',
  },
}

function BannerIcon({ tone }) {
  if (tone === 'error') {
    return (
      <svg className="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 100-16 8 8 0 000 16zm-.75-11.5a.75.75 0 011.5 0v4.25a.75.75 0 01-1.5 0V6.5zm.75 7.5a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
    )
  }
  if (tone === 'warning') {
    return (
      <svg className="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6.5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6.5zm0 7.75a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
    )
  }
  return (
    <svg className="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M18 10A8 8 0 112 10a8 8 0 0116 0zm-7-3a1 1 0 11-2 0 1 1 0 012 0zM9 9.5a.75.75 0 011.5 0v4a.75.75 0 01-1.5 0v-4z"
        clipRule="evenodd"
      />
    </svg>
  )
}

export default function Banner({
  tone = 'info',
  message,
  actionLabel = '',
  onAction = null,
  className = '',
}) {
  if (!message) return null
  const cfg = TONES[tone] || TONES.info

  return (
    <div
      role={cfg.role}
      className={`flex items-start gap-3 px-4 py-3 rounded-2xl border ${cfg.box} ${className}`}
    >
      <BannerIcon tone={tone} />
      <p className="flex-1 text-sm font-medium leading-snug">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-[48px] px-3 -my-2 rounded-xl font-semibold text-sm underline underline-offset-2 shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
