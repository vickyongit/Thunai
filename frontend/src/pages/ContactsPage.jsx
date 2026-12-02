import React, { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  getContacts, createContact, updateContact, deleteContact
} from '../services/contactService.js'
import { sendTestAlert } from '../services/alertService.js'
import LoadingSpinner from '../components/LoadingSpinner.jsx'

const PRIORITY_LABELS = { 1: 'Primary', 2: 'Secondary' }
const PRIORITY_COLORS = {
  1: 'bg-primary-100 text-primary-700',
  2: 'bg-blue-100 text-blue-700',
}

const EMPTY_FORM = {
  name: '', phone: '', relationship: '', priority: 3, notify_on_missed: true, consent_confirmed: false
}

function ContactForm({ initial, onSave, onCancel, saving, serverError }) {
  const [form, setForm] = useState(initial || EMPTY_FORM)
  const [errors, setErrors] = useState({})

  function validate() {
    const e = {}
    if (!form.name.trim() || form.name.trim().length < 2) e.name = 'Name must be at least 2 characters.'
    if (!/^\+?\d{10,15}$/.test(form.phone.trim())) e.phone = 'Phone must be 10–15 digits, optionally starting with +.'
    if (!form.relationship.trim()) e.relationship = 'Relationship is required.'
    if (!form.priority || Number(form.priority) < 1) e.priority = 'Priority must be a positive number.'
    if (!form.consent_confirmed) e.consent_confirmed = 'Please confirm you have this person’s permission.'
    return e
  }

  function handleChange(evt) {
    const { name, value, type, checked } = evt.target
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
    setErrors((e) => ({ ...e, [name]: '' }))
  }

  function handleSubmit(evt) {
    evt.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length > 0) return
    onSave({
      name: form.name.trim(),
      phone: form.phone.trim(),
      relationship: form.relationship.trim(),
      priority: Number(form.priority),
      notify_on_missed: Boolean(form.notify_on_missed),
      consent_confirmed: Boolean(form.consent_confirmed),
    })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {serverError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{serverError}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
          <input name="name" value={form.name} onChange={handleChange} disabled={saving}
            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors.name ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}
            placeholder="Jane Doe" />
          {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
          <input name="phone" value={form.phone} onChange={handleChange} disabled={saving}
            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors.phone ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}
            placeholder="+91xxxxxxxxxx" />
          {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Relationship</label>
          <input name="relationship" value={form.relationship} onChange={handleChange} disabled={saving}
            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors.relationship ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}
            placeholder="son, daughter, doctor…" />
          {errors.relationship && <p className="mt-1 text-xs text-red-600">{errors.relationship}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
          <select name="priority" value={form.priority} onChange={handleChange} disabled={saving}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
            <option value={1}>1 — Primary</option>
            <option value={2}>2 — Secondary</option>
            <option value={3}>3 — Other</option>
            <option value={4}>4 — Other</option>
            <option value={5}>5 — Other</option>
          </select>
          {errors.priority && <p className="mt-1 text-xs text-red-600">{errors.priority}</p>}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
        <input type="checkbox" name="notify_on_missed" checked={form.notify_on_missed}
          onChange={handleChange} disabled={saving} className="rounded text-primary-600" />
        Notify on missed dose
      </label>

      <div>
        <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
          <input type="checkbox" name="consent_confirmed" checked={Boolean(form.consent_confirmed)}
            onChange={handleChange} disabled={saving} className="mt-1 rounded text-primary-600" />
          <span>I have this person&apos;s permission to share my missed-dose alerts with them.</span>
        </label>
        {errors.consent_confirmed && (
          <p className="mt-1 text-xs text-red-600">{errors.consent_confirmed}</p>
        )}
      </div>

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving}
          className="px-5 py-2 bg-primary-600 hover:bg-primary-700 disabled:bg-primary-300 text-white text-sm font-semibold rounded-lg transition">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving}
          className="px-5 py-2 border border-gray-300 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition">
          Cancel
        </button>
      </div>
    </form>
  )
}

function ContactCard({ contact, onEdit, onDelete, onTestAlert, testingId, onConfirmConsent, confirmingId }) {
  const priorityLabel = PRIORITY_LABELS[contact.priority]
  const priorityColor = PRIORITY_COLORS[contact.priority] || 'bg-gray-100 text-gray-600'
  const isSending = testingId === contact.id
  const isConfirming = confirmingId === contact.id
  const hasConsent = Boolean(contact.consent_confirmed)

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center font-bold text-primary-600 text-sm select-none">
            {contact.name[0]?.toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-gray-900 text-sm">{contact.name}</p>
              {priorityLabel && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${priorityColor}`}>
                  {priorityLabel}
                </span>
              )}
              {!hasConsent && (
                <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                  Permission needed
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 capitalize">{contact.relationship}</p>
            <p className="text-xs text-gray-600 mt-0.5">{contact.phone}</p>
          </div>
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap">
          <button
            onClick={() => onTestAlert(contact)}
            disabled={Boolean(testingId) || !hasConsent}
            title={!hasConsent ? 'Confirm permission before sending alerts' : ''}
            className="text-xs px-3 py-1.5 border border-primary-300 bg-primary-50 rounded-lg text-primary-700 font-medium hover:bg-primary-100 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {isSending ? 'Sending…' : 'Send test alert'}
          </button>
          <button onClick={() => onEdit(contact)}
            className="text-xs px-3 py-1.5 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 transition">
            Edit
          </button>
          <button onClick={() => onDelete(contact)}
            className="text-xs px-3 py-1.5 border border-red-200 rounded-lg text-red-600 hover:bg-red-50 transition">
            Delete
          </button>
        </div>
      </div>

      {!hasConsent && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-amber-900">
            Alerts are not sent until permission is confirmed.
          </p>
          <button
            onClick={() => onConfirmConsent(contact)}
            disabled={Boolean(confirmingId)}
            className="text-xs px-3 py-1.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-semibold rounded-lg transition shrink-0"
          >
            {isConfirming ? 'Confirming…' : 'Confirm permission'}
          </button>
        </div>
      )}

      {contact.notify_on_missed && hasConsent && (
        <p className="text-xs text-gray-500 flex items-center gap-1">
          <span>🔔</span> Will be notified on missed doses
        </p>
      )}
    </div>
  )
}

function TestAlertConfirmDialog({ contact, onConfirm, onCancel, loading }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full">
        <h2 className="text-lg font-bold text-gray-900 mb-2">Send test alert?</h2>
        <p className="text-sm text-gray-600 mb-6">
          This will send a real message to <strong>{contact.name}</strong> ({contact.phone}).
        </p>
        <div className="flex gap-3">
          <button onClick={onConfirm} disabled={loading}
            className="flex-1 py-2 bg-primary-600 hover:bg-primary-700 disabled:bg-primary-300 text-white text-sm font-semibold rounded-lg transition">
            {loading ? 'Sending…' : 'Send alert'}
          </button>
          <button onClick={onCancel} disabled={loading}
            className="flex-1 py-2 border border-gray-300 text-gray-700 text-sm rounded-lg hover:bg-gray-50 transition">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function ConfirmDialog({ name, onConfirm, onCancel, loading }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full">
        <h2 className="text-lg font-bold text-gray-900 mb-2">Delete contact?</h2>
        <p className="text-sm text-gray-500 mb-6">
          Are you sure you want to remove <strong>{name}</strong>? This cannot be undone.
        </p>
        <div className="flex gap-3">
          <button onClick={onConfirm} disabled={loading}
            className="flex-1 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-sm font-semibold rounded-lg transition">
            {loading ? 'Deleting…' : 'Delete'}
          </button>
          <button onClick={onCancel} disabled={loading}
            className="flex-1 py-2 border border-gray-300 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function ContactsPage() {
  const [contacts, setContacts] = useState([])
  const [loadState, setLoadState] = useState({ loading: true, error: null })
  const [showForm, setShowForm] = useState(false)
  const [editingContact, setEditingContact] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [testTarget, setTestTarget] = useState(null)
  const [testingId, setTestingId] = useState(null)
  const [testNotice, setTestNotice] = useState(null)
  const [confirmingId, setConfirmingId] = useState(null)

  const fetchContacts = useCallback(async () => {
    setLoadState({ loading: true, error: null })
    try {
      const res = await getContacts()
      setContacts(res.data?.contacts || [])
      setLoadState({ loading: false, error: null })
    } catch (err) {
      setLoadState({ loading: false, error: err.message })
    }
  }, [])

  useEffect(() => { fetchContacts() }, [fetchContacts])

  async function handleSave(formData) {
    setSaving(true)
    setFormError('')
    try {
      if (editingContact) {
        await updateContact(editingContact.id, formData)
      } else {
        await createContact(formData)
      }
      setShowForm(false)
      setEditingContact(null)
      await fetchContacts()
    } catch (err) {
      setFormError(err.message || 'Failed to save contact.')
    } finally {
      setSaving(false)
    }
  }

  function handleEditClick(contact) {
    setEditingContact(contact)
    setFormError('')
    setShowForm(true)
  }

  function handleAddClick() {
    setEditingContact(null)
    setFormError('')
    setShowForm(true)
  }

  function handleCancel() {
    setShowForm(false)
    setEditingContact(null)
    setFormError('')
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteContact(deleteTarget.id)
      setDeleteTarget(null)
      await fetchContacts()
    } catch (err) {
      setDeleteTarget(null)
      setLoadState((s) => ({ ...s, error: err.message }))
    } finally {
      setDeleting(false)
    }
  }

  async function handleTestAlertConfirm() {
    if (!testTarget) return
    const target = testTarget
    setTestingId(target.id)
    setTestNotice(null)
    try {
      const res = await sendTestAlert(target.id)
      setTestTarget(null)
      setTestNotice({
        type: 'success',
        text: res.message || `Test alert sent to ${target.name}.`,
      })
    } catch (err) {
      setTestTarget(null)
      setTestNotice({
        type: 'error',
        text: err.message || 'Failed to send test alert.',
      })
    } finally {
      setTestingId(null)
    }
  }

  async function handleConfirmConsent(contact) {
    setConfirmingId(contact.id)
    setTestNotice(null)
    try {
      await updateContact(contact.id, { consent_confirmed: true })
      await fetchContacts()
      setTestNotice({
        type: 'success',
        text: `Permission confirmed for ${contact.name}.`,
      })
    } catch (err) {
      setTestNotice({
        type: 'error',
        text: err.message || 'Could not confirm permission.',
      })
    } finally {
      setConfirmingId(null)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Trusted Contacts</h1>
        {!showForm && contacts.length < 5 && (
          <button onClick={handleAddClick}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-lg transition">
            + Add Contact
          </button>
        )}
      </div>

      {/* Test alert feedback */}
      {testNotice && (
        <div
          role="status"
          className={`p-4 rounded-xl text-sm flex items-center justify-between gap-3 border ${
            testNotice.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{testNotice.text}</span>
          <button
            onClick={() => setTestNotice(null)}
            className="text-xs underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Add/Edit form */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-800 mb-4">
            {editingContact ? 'Edit Contact' : 'New Contact'}
          </h2>
          <ContactForm
            initial={editingContact ? {
              name: editingContact.name,
              phone: editingContact.phone,
              relationship: editingContact.relationship,
              priority: editingContact.priority,
              notify_on_missed: editingContact.notify_on_missed,
              consent_confirmed: Boolean(editingContact.consent_confirmed),
            } : EMPTY_FORM}
            onSave={handleSave}
            onCancel={handleCancel}
            saving={saving}
            serverError={formError}
          />
        </div>
      )}

      {/* Loading */}
      {loadState.loading && (
        <div className="flex justify-center py-12"><LoadingSpinner size="md" message="Loading contacts…" /></div>
      )}

      {/* Error */}
      {!loadState.loading && loadState.error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          {loadState.error}
          <button onClick={fetchContacts} className="ml-3 underline text-red-600">Retry</button>
        </div>
      )}

      {/* Empty state */}
      {!loadState.loading && !loadState.error && contacts.length === 0 && !showForm && (
        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-300">
          <div className="text-5xl mb-4">👥</div>
          <h2 className="text-lg font-semibold text-gray-700 mb-2">No trusted contacts yet</h2>
          <p className="text-sm text-gray-400 mb-6 max-w-xs mx-auto">
            Add family members or doctors so they can be alerted if you miss a dose.
          </p>
          <button onClick={handleAddClick}
            className="px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-lg transition">
            Add your first contact
          </button>
        </div>
      )}

      {/* Contact list */}
      {!loadState.loading && contacts.length > 0 && (
        <div className="space-y-3">
          {contacts.map((c) => (
            <ContactCard
              key={c.id}
              contact={c}
              onEdit={handleEditClick}
              onDelete={setDeleteTarget}
              onTestAlert={(contact) => {
                setTestNotice(null)
                setTestTarget(contact)
              }}
              testingId={testingId}
              onConfirmConsent={handleConfirmConsent}
              confirmingId={confirmingId}
            />
          ))}
          {contacts.length >= 5 && (
            <p className="text-xs text-center text-gray-400">Maximum of 5 contacts reached.</p>
          )}
        </div>
      )}

      {/* Delete confirm dialog */}
      {deleteTarget && (
        <ConfirmDialog
          name={deleteTarget.name}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
          loading={deleting}
        />
      )}

      {/* Test alert confirm dialog */}
      {testTarget && (
        <TestAlertConfirmDialog
          contact={testTarget}
          onConfirm={handleTestAlertConfirm}
          onCancel={() => setTestTarget(null)}
          loading={Boolean(testingId)}
        />
      )}
    </div>
  )
}

export default ContactsPage
