import React from 'react'

const SIZE_CLASSES = {
  sm: 'h-5 w-5 border-2',
  md: 'h-8 w-8 border-[3px]',
  lg: 'h-12 w-12 border-4',
}

export default function Spinner({ size = 'md', message = 'Loading…', className = '', inline = false }) {
  const ringClass = SIZE_CLASSES[size] || SIZE_CLASSES.md

  if (inline) {
    return (
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-2 ${className}`}
      >
        <span
          aria-hidden="true"
          className={`inline-block rounded-full border-current border-t-transparent animate-spin ${ringClass}`}
        />
        <span className="sr-only">{message}</span>
      </span>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 py-6 text-slate-700 ${className}`}
    >
      <div
        aria-hidden="true"
        className={`rounded-full border-primary-700 border-t-transparent animate-spin ${ringClass}`}
      />
      {message && <p className="text-base font-medium text-center">{message}</p>}
    </div>
  )
}
