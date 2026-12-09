import React, { useCallback, useEffect, useRef, useState } from 'react'
import AppLayout, { GlobalStatusBanners } from '../components/AppLayout.jsx'
import Banner from '../components/Banner.jsx'
import Button from '../components/Button.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import ContactCard from '../components/ContactCard.jsx'
import ContactForm from '../components/ContactForm.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import ScreenHeader from '../components/ScreenHeader.jsx'
import { create, list, remove, testAlert, update } from '../services/contacts.js'

function ContactsSkeleton() {
  return (
    <div role="status" aria-label="Loading trusted contacts" className="space-y-3">
      {[1, 2].map((item) => (
        <div
          key={item}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 animate-pulse"
        >
          <div className="h-6 w-40 bg-slate-200 rounded" />
          <div className="h-4 w-28 bg-slate-200 rounded" />
          <div className="h-4 w-36 bg-slate-200 rounded" />
          <div className="h-12 w-full bg-slate-200 rounded-2xl" />
        </div>
      ))}
    </div>
  )
}

export default function FamilyPage() {
  const [contacts, setContacts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [banner, setBanner] = useState({ tone: 'info', message: '' })

  const [showForm, setShowForm] = useState(false)
  const [editingContact, setEditingContact] = useState(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [testTarget, setTestTarget] = useState(null)
  const [testingId, setTestingId] = useState(null)
  const [confirmingId, setConfirmingId] = useState(null)

  const mountedRef = useRef(true)
  const hasLoadedOnceRef = useRef(false)
  const formCancelRef = useRef(null)

  const fetchContacts = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      if (hasLoadedOnceRef.current) setRefreshing(true)
      else setLoading(true)
    }

    const res = await list()
    if (!mountedRef.current) return

    if (res.ok && res.data) {
      const items = Array.isArray(res.data.contacts) ? res.data.contacts : []
      setContacts(items)
      hasLoadedOnceRef.current = true
      setLoadError('')
    } else if (!hasLoadedOnceRef.current) {
      setLoadError(res.error?.message || 'Could not load trusted contacts.')
    } else {
      setBanner({
        tone: 'error',
        message: res.error?.message || 'Unable to refresh contacts right now.',
      })
    }

    setLoading(false)
    setRefreshing(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    fetchContacts()
    return () => {
      mountedRef.current = false
    }
  }, [fetchContacts])

  function handleOpenAdd() {
    setBanner({ tone: 'info', message: '' })
    setEditingContact(null)
    setShowForm(true)
  }

  function handleOpenEdit(contact) {
    setBanner({ tone: 'info', message: '' })
    setEditingContact(contact)
    setShowForm(true)
  }

  function handleCloseForm() {
    setShowForm(false)
    setEditingContact(null)
  }

  async function handleSaveForm(payload) {
    const res = editingContact
      ? await update(editingContact.id, payload)
      : await create(payload)

    if (!mountedRef.current) return res
    if (!res.ok) return res

    const wasEditing = Boolean(editingContact)
    setShowForm(false)
    setEditingContact(null)
    setBanner({
      tone: 'success',
      message: wasEditing ? 'Trusted contact updated.' : 'Trusted contact added.',
    })
    await fetchContacts({ silent: true })
    return res
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    const targetId = deleteTarget.id
    const targetName = deleteTarget.name || 'contact'

    const res = await remove(targetId)
    if (!mountedRef.current) return

    setDeleting(false)
    setDeleteTarget(null)

    if (res.ok) {
      setBanner({ tone: 'success', message: `${targetName} removed.` })
      await fetchContacts({ silent: true })
      return
    }

    if (res.status === 404) {
      setContacts((prev) => prev.filter((c) => c.id !== targetId))
      setBanner({ tone: 'info', message: `${targetName} was already removed.` })
      return
    }

    setBanner({
      tone: 'error',
      message: res.error?.message || 'Could not remove contact. Please try again.',
    })
  }

  async function handleConfirmConsent(contact) {
    if (!contact?.id || confirmingId) return
    setBanner({ tone: 'info', message: '' })
    setConfirmingId(contact.id)

    const res = await update(contact.id, { consent_confirmed: true })
    if (!mountedRef.current) return

    setConfirmingId(null)
    if (res.ok) {
      setBanner({ tone: 'success', message: `Permission confirmed for ${contact.name}.` })
      await fetchContacts({ silent: true })
    } else {
      setBanner({
        tone: 'error',
        message: res.error?.message || 'Could not confirm permission.',
      })
    }
  }

  async function handleConfirmTestAlert() {
    if (!testTarget || testingId) return
    const target = testTarget
    setBanner({ tone: 'info', message: '' })
    setTestingId(target.id)

    const res = await testAlert(target.id)
    if (!mountedRef.current) return

    setTestingId(null)
    setTestTarget(null)

    if (res.ok) {
      // Display the backend's exact message (handles log vs twilio mode honestly).
      setBanner({
        tone: 'success',
        message: res.message || `Test alert processed for ${target.name}.`,
      })
    } else {
      setBanner({
        tone: 'error',
        message: res.error?.message || 'Could not send test alert.',
      })
    }
  }

  if (showForm) {
    return (
      <div className="min-h-screen bg-surface-muted flex flex-col">
        <ScreenHeader
          title={editingContact ? 'Edit Contact' : 'Add Trusted Contact'}
          subtitle={editingContact ? editingContact.name : 'Family or caregiver'}
          onBack={() => {
            if (formCancelRef.current) formCancelRef.current()
            else handleCloseForm()
          }}
        />
        <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-10 pb-safe pl-safe pr-safe space-y-4">
          <GlobalStatusBanners />
          <ContactForm
            key={editingContact ? editingContact.id : 'new'}
            initial={editingContact}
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
      onClick={() => fetchContacts()}
      disabled={loading || refreshing}
      aria-label="Refresh trusted contacts"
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
    <AppLayout title="Family" subtitle="Trusted contacts" headerRight={refreshButton}>
      {banner.message && (
        <Banner
          tone={banner.tone}
          message={banner.message}
          actionLabel="Dismiss"
          onAction={() => setBanner({ tone: 'info', message: '' })}
        />
      )}

      {loading && <ContactsSkeleton />}

      {!loading && loadError && (
        <ErrorState
          title="Could not load trusted contacts"
          message={loadError}
          onRetry={() => fetchContacts()}
        />
      )}

      {!loading && !loadError && contacts.length === 0 && (
        <EmptyState
          title="No trusted contacts yet"
          description="Add a trusted family member, caregiver, or doctor so they can be alerted if you miss a medicine dose."
          actionLabel="Add Trusted Contact"
          onAction={handleOpenAdd}
        />
      )}

      {!loading && !loadError && contacts.length > 0 && (
        <div className="space-y-4">
          <Button fullWidth size="lg" onClick={handleOpenAdd}>
            + Add Trusted Contact
          </Button>

          <ul aria-label="Trusted contacts list" className="space-y-3">
            {contacts.map((contact) => (
              <li key={contact.id}>
                <ContactCard
                  contact={contact}
                  isTesting={testingId === contact.id}
                  testingAny={Boolean(testingId)}
                  isConfirming={confirmingId === contact.id}
                  onEdit={handleOpenEdit}
                  onDelete={setDeleteTarget}
                  onTestAlert={(c) => {
                    setBanner({ tone: 'info', message: '' })
                    setTestTarget(c)
                  }}
                  onConfirmConsent={handleConfirmConsent}
                />
              </li>
            ))}
          </ul>

          {contacts.length >= 5 && (
            <p className="text-sm text-center text-slate-600 py-1">
              Maximum of 5 contacts reached.
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.name || 'contact'}?`}
        message={`Are you sure you want to remove ${deleteTarget?.name || 'this contact'} from your trusted contacts? This cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />

      <ConfirmDialog
        open={Boolean(testTarget)}
        title="Send test alert?"
        message={`Send a test alert to ${testTarget?.name || 'this contact'} (${testTarget?.phone || ''})?`}
        confirmLabel="Send test alert"
        cancelLabel="Cancel"
        confirmVariant="primary"
        loading={Boolean(testingId)}
        onConfirm={handleConfirmTestAlert}
        onCancel={() => {
          if (!testingId) setTestTarget(null)
        }}
      />
    </AppLayout>
  )
}
