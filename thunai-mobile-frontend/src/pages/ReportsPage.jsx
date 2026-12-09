import React from 'react'
import AppLayout from '../components/AppLayout.jsx'
import EmptyState from '../components/EmptyState.jsx'

export default function ReportsPage() {
  return (
    <AppLayout title="Reports" subtitle="Adherence & wellness">
      <EmptyState
        title="Adherence Reports"
        description="Weekly adherence charts and daily wellness tips arrive in a later step."
      />
    </AppLayout>
  )
}
