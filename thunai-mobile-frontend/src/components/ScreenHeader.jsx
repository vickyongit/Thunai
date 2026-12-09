import React from 'react'

export default function ScreenHeader({
  title,
  subtitle = '',
  onBack = null,
  rightSlot = null,
}) {
  return (
    <header className="sticky top-0 z-20 bg-primary-700 text-white pt-safe pl-safe pr-safe shadow-sm">
      <div className="flex items-center justify-between gap-3 px-4 py-3 min-h-[64px]">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="min-w-[48px] min-h-[48px] -ml-2 flex items-center justify-center rounded-xl active:bg-primary-800"
            >
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight truncate">{title}</h1>
            {subtitle && (
              <p className="text-sm text-primary-100 leading-tight truncate">{subtitle}</p>
            )}
          </div>
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </header>
  )
}
