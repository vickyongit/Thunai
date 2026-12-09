import React from 'react'

export default function Card({ title, subtitle, children, className = '', as: Component = 'section' }) {
  return (
    <Component
      className={`elder-card bg-white rounded-2xl border border-slate-200 shadow-sm p-5 ${className}`}
    >
      {(title || subtitle) && (
        <div className="mb-3">
          {title && <h2 className="text-lg font-bold text-slate-900">{title}</h2>}
          {subtitle && <p className="text-sm text-slate-600 mt-0.5">{subtitle}</p>}
        </div>
      )}
      {children}
    </Component>
  )
}
