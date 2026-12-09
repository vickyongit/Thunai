import React from 'react'

export default function Toast({ message }) {
  if (!message) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-full bg-slate-900 text-white text-sm font-semibold shadow-lg max-w-[90vw] text-center pointer-events-none"
    >
      {message}
    </div>
  )
}
