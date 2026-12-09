import React, { useCallback, useEffect, useRef, useState } from 'react'
import AppLayout, { GlobalStatusBanners } from '../components/AppLayout.jsx'
import Banner from '../components/Banner.jsx'
import Button from '../components/Button.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import MedicineCard from '../components/MedicineCard.jsx'
import MedicineForm from '../components/MedicineForm.jsx'
import ScreenHeader from '../components/ScreenHeader.jsx'
import { create, list, remove, update } from '../services/medicines.js'

function MedicinesSkeleton() {
  return (
    <div role="status" aria-label="Loading medicines" className="space-y-3">
      {[1, 2, 3].map((item) => (
        <div
          key={item}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 animate-pulse"
        >
          <div className="h-6 w-44 bg-slate-200 rounded" />
          <div className="h-4 w-32 bg-slate-200 rounded" />
          <div className="flex gap-2">
            <div className="h-7 w-16 bg-slate-200 rounded-full" />
            <div className="h-7 w-16 bg-slate-200 rounded-full" />
          </div>
          <div className="h-12 w-full bg-slate-200 rounded-2xl" />
        </div>
      ))}
    </div>
  )
}

export default function MedicinesPage() {
  const [medicines, setMedicines] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionBanner, setActionBanner] = useState({ tone: 'info', message: '' })

  const [showForm, setShowForm] = useState(false)
  const [editingMed, setEditingMed] = useState(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [togglingIds, setTogglingIds] = useState(() => new Set())

  const mountedRef = useRef(true)
  const hasLoadedOnceRef = useRef(false)
  const formCancelRef = useRef(null)

  const fetchMedicines = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      if (hasLoadedOnceRef.current) setRefreshing(true)
      else setLoading(true)
    }

    const res = await list()
    if (!mountedRef.current) return

    if (res.ok && res.data) {
      const items = Array.isArray(res.data.medicines) ? res.data.medicines : []
      setMedicines(items)
      hasLoadedOnceRef.current = true
      setLoadError('')
    } else if (!hasLoadedOnceRef.current) {
      setLoadError(res.error?.message || 'Could not load your medicines.')
    } else {
      setActionBanner({
        tone: 'error',
        message: res.error?.message || 'Unable to refresh medicines right now.',
      })
    }

    setLoading(false)
    setRefreshing(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    fetchMedicines()
    return () => {
      mountedRef.current = false
    }
  }, [fetchMedicines])

  function handleOpenAdd() {
    setActionBanner({ tone: 'info', message: '' })
    setEditingMed(null)
    setShowForm(true)
  }

  function handleOpenEdit(med) {
    setActionBanner({ tone: 'info', message: '' })
    setEditingMed(med)
    setShowForm(true)
  }

  function handleCloseForm() {
    setShowForm(false)
    setEditingMed(null)
  }

  async function handleSaveForm(payload) {
    const res = editingMed
      ? await update(editingMed.id, payload)
      : await create(payload)

    if (!mountedRef.current) return res
    if (!res.ok) return res

    const wasEditing = Boolean(editingMed)
    setShowForm(false)
    setEditingMed(null)
    setActionBanner({
      tone: 'success',
      message: wasEditing ? 'Medicine updated.' : 'Medicine added.',
    })
    await fetchMedicines()
    return res
  }

  async function handleToggleActive(med) {
    if (!med?.id || togglingIds.has(med.id)) return
    setActionBanner({ tone: 'info', message: '' })
    setTogglingIds((prev) => new Set(prev).add(med.id))

    const res = await update(med.id, { is_active: !(med.is_active !== false) })
    if (!mountedRef.current) return

    if (res.ok) {
      await fetchMedicines({ silent: true })
    } else {
      setActionBanner({
        tone: 'error',
        message: res.error?.message || 'Could not update medicine status.',
      })
    }

    if (mountedRef.current) {
      setTogglingIds((prev) => {
        const next = new Set(prev)
        next.delete(med.id)
        return next
      })
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    const targetId = deleteTarget.id
    const targetName = deleteTarget.name || 'medicine'

    const res = await remove(targetId)
    if (!mountedRef.current) return

    setDeleting(false)
    setDeleteTarget(null)

    if (res.ok) {
      setActionBanner({ tone: 'success', message: `${targetName} deleted.` })
      await fetchMedicines({ silent: true })
      return
    }

    if (res.status === 404) {
      setMedicines((prev) => prev.filter((item) => item.id !== targetId))
      setActionBanner({
        tone: 'info',
        message: `${targetName} was already deleted.`,
      })
      return
    }

    setActionBanner({
      tone: 'error',
      message: res.error?.message || 'Could not delete medicine. Please try again.',
    })
  }

  if (showForm) {
    return (
      <div className="min-h-screen bg-surface-muted flex flex-col">
        <ScreenHeader
          title={editingMed ? 'Edit Medicine' : 'Add Medicine'}
          subtitle={editingMed ? editingMed.name : 'Set your dose schedule'}
          onBack={() => {
            if (formCancelRef.current) {
              formCancelRef.current()
            } else {
              handleCloseForm()
            }
          }}
        />
        <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-10 pb-safe pl-safe pr-safe space-y-4">
          <GlobalStatusBanners />
          <MedicineForm
            key={editingMed ? editingMed.id : 'new'}
            initial={editingMed}
            onSave={handleSaveForm}
            onCancel={handleCloseForm}
            registerRequestCancel={(fn) => {
              formCancelRef.current = fn
            }}
          />
        </main>
      </div>
    )
  }

  const refreshButton = (
    <button
      type="button"
      onClick={() => fetchMedicines()}
      disabled={loading || refreshing}
      aria-label="Refresh medicines"
      className="min-w-[48px] min-h-[48px] px-3 flex items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-white active:bg-primary-800 disabled:opacity-60"
    >
      <svg
        className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 4v5h5M20 20v-5h-5M5.6 15A8 8 0 0019 12M18.4 9A8 8 0 005 12"
        />
      </svg>
      <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
    </button>
  )

  return (
    <AppLayout title="Medicines" subtitle="Your prescriptions" headerRight={refreshButton}>
      {actionBanner.message && (
        <Banner
          tone={actionBanner.tone}
          message={actionBanner.message}
          actionLabel="Dismiss"
          onAction={() => setActionBanner({ tone: 'info', message: '' })}
        />
      )}

      {loading && <MedicinesSkeleton />}

      {!loading && loadError && (
        <ErrorState
          title="Could not load medicines"
          message={loadError}
          onRetry={() => fetchMedicines()}
        />
      )}

      {!loading && !loadError && medicines.length === 0 && (
        <EmptyState
          title="No medicines yet"
          description="Add your first medicine to build your daily reminder schedule."
          actionLabel="Add Medicine"
          onAction={handleOpenAdd}
        />
      )}

      {!loading && !loadError && medicines.length > 0 && (
        <div className="space-y-4">
          <Button fullWidth size="lg" onClick={handleOpenAdd}>
            + Add Medicine
          </Button>

          <ul aria-label="Medicines list" className="space-y-3">
            {medicines.map((med) => (
              <li key={med.id}>
                <MedicineCard
                  medicine={med}
                  isToggling={togglingIds.has(med.id)}
                  onEdit={handleOpenEdit}
                  onDelete={setDeleteTarget}
                  onToggleActive={handleToggleActive}
                />
              </li>
            ))}
          </ul>

          {medicines.length >= 30 && (
            <p className="text-sm text-center text-slate-600 py-1">
              Maximum of 30 medicines reached.
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'medicine'}?`}
        message={`This removes ${deleteTarget?.name || 'this medicine'} from your active list. Past dose records are preserved.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />
    </AppLayout>
  )
}
