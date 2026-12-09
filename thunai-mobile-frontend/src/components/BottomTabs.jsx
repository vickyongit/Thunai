import React from 'react'
import { NavLink } from 'react-router-dom'

export const TABS = [
  { to: '/today', label: 'Today', icon: 'sun' },
  { to: '/medicines', label: 'Medicines', icon: 'pill' },
  { to: '/family', label: 'Family', icon: 'users' },
  { to: '/reports', label: 'Reports', icon: 'chart' },
  { to: '/more', label: 'More', icon: 'menu' },
]

function TabIcon({ name, active }) {
  const strokeWidth = active ? '2.2' : '1.8'
  switch (name) {
    case 'sun':
      return (
        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path strokeLinecap="round" d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      )
    case 'pill':
      return (
        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 20.5L3.5 13.5a4.95 4.95 0 117-7l7 7a4.95 4.95 0 11-7 7z" />
          <path strokeLinecap="round" d="M8.5 8.5l7 7" />
        </svg>
      )
    case 'users':
      return (
        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
          <circle cx="9" cy="8" r="3.5" />
          <path strokeLinecap="round" d="M3 19.5c0-3.04 2.69-5.5 6-5.5s6 2.46 6 5.5" />
          <circle cx="17" cy="9" r="2.5" />
          <path strokeLinecap="round" d="M16.5 14.2c2.55.35 4.5 2.42 4.5 5.3" />
        </svg>
      )
    case 'chart':
      return (
        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M7 16v-4M12 16V7M17 16v-7" />
        </svg>
      )
    case 'menu':
    default:
      return (
        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
          <circle cx="6" cy="12" r="1.5" fill="currentColor" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          <circle cx="18" cy="12" r="1.5" fill="currentColor" />
        </svg>
      )
  }
}

export default function BottomTabs() {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 pb-safe pl-safe pr-safe shadow-[0_-2px_10px_rgba(15,23,42,0.06)]"
    >
      <ul className="grid grid-cols-5 max-w-xl mx-auto">
        {TABS.map((tab) => (
          <li key={tab.to}>
            <NavLink
              to={tab.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 min-h-[58px] py-2 px-1 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'text-primary-700 bg-primary-50/70'
                    : 'text-slate-600 active:bg-slate-100'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <TabIcon name={tab.icon} active={isActive} />
                  <span>{tab.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
