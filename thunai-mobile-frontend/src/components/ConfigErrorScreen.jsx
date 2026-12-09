import React from 'react'
import ScreenHeader from './ScreenHeader.jsx'

export default function ConfigErrorScreen({ message }) {
  return (
    <div className="min-h-screen bg-surface-muted flex flex-col">
      <ScreenHeader title="THUNAI" subtitle="Configuration required" />
      <main className="flex-1 flex items-center justify-center p-5 pb-safe">
        <div
          role="alert"
          className="w-full max-w-md bg-white rounded-3xl border-2 border-red-200 p-6 space-y-4 shadow-sm"
        >
          <p className="text-sm font-bold uppercase tracking-wide text-red-700">
            Configuration Error
          </p>
          <h2 className="text-2xl font-bold text-slate-900">
            API URL is not configured
          </h2>
          <p className="text-base text-slate-700 leading-relaxed">{message}</p>
          <p className="text-sm text-slate-600">
            Check <code className="bg-slate-100 px-1.5 py-0.5 rounded">.env</code> and set{' '}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded">VITE_API_URL</code>, then rebuild the app.
          </p>
        </div>
      </main>
    </div>
  )
}
