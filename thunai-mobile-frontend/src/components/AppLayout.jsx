import React from 'react'
import { useNetworkStatus } from '../context/NetworkStatusContext.jsx'
import Banner from './Banner.jsx'
import BottomTabs from './BottomTabs.jsx'
import ScreenHeader from './ScreenHeader.jsx'

export function GlobalStatusBanners({ className = '' }) {
  const { isOnline, serverStatus } = useNetworkStatus()

  if (!isOnline) {
    return (
      <div className={className}>
        <Banner
          tone="error"
          message="You are offline. Check your connection and try again."
        />
      </div>
    )
  }

  if (serverStatus === 'waking') {
    return (
      <div className={className}>
        <Banner
          tone="warning"
          message="Waking up the server, this can take up to a minute..."
        />
      </div>
    )
  }

  return null
}

export default function AppLayout({ title, subtitle = '', headerRight = null, children }) {
  return (
    <div className="min-h-screen bg-surface-muted flex flex-col">
      <ScreenHeader title={title} subtitle={subtitle} rightSlot={headerRight} />
      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-28 pl-safe pr-safe space-y-4">
        <GlobalStatusBanners />
        {children}
      </main>
      <BottomTabs />
    </div>
  )
}
