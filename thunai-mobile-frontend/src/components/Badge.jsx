import React from 'react'

const VARIANTS = {
  taken: {
    classes: 'bg-status-taken-bg text-status-taken-text border-status-taken-border',
    defaultLabel: 'Taken',
  },
  pending: {
    classes: 'bg-status-pending-bg text-status-pending-text border-status-pending-border',
    defaultLabel: 'Pending',
  },
  missed: {
    classes: 'bg-status-missed-bg text-status-missed-text border-status-missed-border',
    defaultLabel: 'Missed',
  },
  neutral: {
    classes: 'bg-slate-100 text-slate-800 border-slate-300',
    defaultLabel: 'Info',
  },
}

function StatusIcon({ variant }) {
  if (variant === 'taken') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M16.704 5.29a1 1 0 010 1.415l-7.25 7.25a1 1 0 01-1.414 0l-3.25-3.25a1 1 0 111.414-1.415L8.75 11.836l6.543-6.546a1 1 0 011.411 0z"
          clipRule="evenodd"
        />
      </svg>
    )
  }
  if (variant === 'pending') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="10" cy="10" r="7" />
        <path strokeLinecap="round" d="M10 6v4l2.5 2" />
      </svg>
    )
  }
  if (variant === 'missed') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 100-16 8 8 0 000 16zm-.75-11.5a.75.75 0 011.5 0v4.25a.75.75 0 01-1.5 0V6.5zm.75 7.5a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
    )
  }
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <circle cx="10" cy="10" r="4" />
    </svg>
  )
}

export default function Badge({ variant = 'neutral', children, className = '' }) {
  const cfg = VARIANTS[variant] || VARIANTS.neutral
  const label = children || cfg.defaultLabel

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-sm font-semibold ${cfg.classes} ${className}`}
    >
      <StatusIcon variant={variant} />
      <span>{label}</span>
    </span>
  )
}
