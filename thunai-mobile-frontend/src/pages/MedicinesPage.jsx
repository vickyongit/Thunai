import React from 'react'
import AppLayout from '../components/AppLayout.jsx'
import EmptyState from '../components/EmptyState.jsx'

export default function MedicinesPage() {
  return (
    <AppLayout title="Medicines" subtitle="Your prescriptions">
      <EmptyState
        title="Medicines List"
        description="Adding, editing, and managing your daily medicines arrives in a later step."
      />
    </AppLayout>
  )
}
