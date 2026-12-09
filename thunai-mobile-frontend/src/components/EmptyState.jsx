import React from 'react'
import { Link } from 'react-router-dom'
import Button from './Button.jsx'

export default function EmptyState({
  title,
  description,
  icon = null,
  actionLabel = '',
  actionTo = '',
  onAction = null,
  className = '',
}) {
  return (
    <div
      className={`elder-card bg-white rounded-2xl border border-slate-200 p-6 text-center flex flex-col items-center gap-3 ${className}`}
    >
      <div
        className="w-14 h-14 rounded-2xl bg-primary-50 text-primary-700 flex items-center justify-center"
        aria-hidden="true"
      >
        {icon || (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="4" y="5" width="16" height="14" rx="3" />
            <path strokeLinecap="round" d="M8 10h8M8 14h5" />
          </svg>
        )}
      </div>
      <h2 className="text-xl font-bold text-slate-900">{title}</h2>
      {description && <p className="text-base text-slate-600 max-w-sm leading-relaxed">{description}</p>}
      {actionLabel && actionTo ? (
        <Link
          to={actionTo}
          className="mt-2 inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-2xl font-semibold text-base bg-primary-700 text-white active:bg-primary-800 shadow-sm"
        >
          {actionLabel}
        </Link>
      ) : actionLabel && onAction ? (
        <Button onClick={onAction} className="mt-2">
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}
