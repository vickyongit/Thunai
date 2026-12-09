import React from 'react'
import AppLayout from '../components/AppLayout.jsx'
import EmptyState from '../components/EmptyState.jsx'

export default function FamilyPage() {
  return (
    <AppLayout title="Family" subtitle="Trusted contacts">
      <EmptyState
        title="Family & Alerts"
        description="Managing trusted family contacts and alert history arrives in a later step."
      />
    </AppLayout>
  )
}
