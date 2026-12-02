import React, { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { getAlerts } from '../services/alertService.js'
import LoadingSpinner from '../components/LoadingSpinner.jsx'

const STATUS_STYLES = {
  sent: 'bg-green-100 text-green-800 border border-green-200',
  failed: 'bg-red-100 text-red-800 border border-red-200',
  skipped: 'bg-gray-100 text-gray-700 border border-gray-200',
  queued: 'bg-yellow-100 text-yellow-800 border border-yellow-200',
}

const CHANNEL_LABELS = {
  sms: 'SMS',
  voice: 'Voice Call',
}

function formatAlertTime(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function getLevelLabel(level) {
  if (level === 1) return 'Primary'
  if (level === 2) return 'Secondary'
  return `Level ${level}`
}

function AlertsPage() {
  const [alerts, setAlerts] = useState([])
  const [provider, setProvider] = useState(null)
  const [loadState, setLoadState] = useState({ loading: true, error: null })

  const fetchAlerts = useCallback(async () => {
    setLoadState({ loading: true, error: null })
    try {
      const res = await getAlerts(50)
      setAlerts(res.data?.alerts || [])
      setProvider(res.data?.provider || null)
      setLoadState({ loading: false, error: null })
    } catch (err) {
      setLoadState({ loading: false, error: err.message || 'Failed to load alerts.' })
    }
  }, [])

  useEffect(() => {
    fetchAlerts()
  }, [fetchAlerts])

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Family Alerts</h1>
          <p className="text-sm text-gray-600 mt-1">
            History of missed-dose alerts and test messages sent to your trusted contacts.
          </p>
        </div>
        <button
          onClick={fetchAlerts}
          disabled={loadState.loading}
          className="px-4 py-2 border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 text-sm font-medium rounded-lg transition"
        >
          Refresh
        </button>
      </div>

      {/* Test mode banner when provider is "log" */}
      {provider === 'log' && (
        <div
          role="status"
          className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-sm font-medium flex items-center gap-2"
        >
          <span aria-hidden="true">ℹ️</span>
          <span>Test mode: no real messages are being sent</span>
        </div>
      )}

      {/* Loading state */}
      {loadState.loading && (
        <div className="flex justify-center py-12">
          <LoadingSpinner size="md" message="Loading alerts…" />
        </div>
      )}

      {/* Error state */}
      {!loadState.loading && loadState.error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm flex items-center justify-between gap-4">
          <span>{loadState.error}</span>
          <button
            onClick={fetchAlerts}
            className="px-3 py-1.5 bg-white border border-red-300 rounded-lg text-red-700 font-semibold hover:bg-red-50 transition shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!loadState.loading && !loadState.error && alerts.length === 0 && (
        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-300 px-6">
          <div className="text-5xl mb-4" aria-hidden="true">🔔</div>
          <h2 className="text-lg font-semibold text-gray-800 mb-2">No alerts sent yet</h2>
          <p className="text-sm text-gray-600 mb-6 max-w-sm mx-auto">
            When a medicine dose is missed, Thunai automatically escalates alerts from your primary
            to your secondary trusted contact.
          </p>
          <Link
            to="/contacts"
            className="inline-block px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-lg transition"
          >
            Manage Trusted Contacts
          </Link>
        </div>
      )}

      {/* Alerts list */}
      {!loadState.loading && !loadState.error && alerts.length > 0 && (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const statusClass = STATUS_STYLES[alert.status] || STATUS_STYLES.skipped
            const channelLabel = CHANNEL_LABELS[alert.channel] || alert.channel?.toUpperCase() || 'SMS'
            const levelLabel = getLevelLabel(alert.level)

            return (
              <div
                key={alert.id}
                className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-gray-900 text-base">
                        {alert.contact_name || 'Trusted Contact'}
                      </span>
                      {alert.contact_relationship && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 capitalize font-medium">
                          {alert.contact_relationship}
                        </span>
                      )}
                      <span className="text-xs px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 font-medium border border-primary-200">
                        {levelLabel}
                      </span>
                      {alert.kind === 'test' && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-medium">
                          Test
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-600">
                      {formatAlertTime(alert.created_at)}
                      {alert.phone_masked ? ` · ${alert.phone_masked}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                      {channelLabel}
                    </span>
                    <span className={`text-xs px-2.5 py-1 rounded-full font-semibold capitalize ${statusClass}`}>
                      {alert.status}
                    </span>
                  </div>
                </div>

                {alert.error && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5">
                    Reason: {alert.error}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default AlertsPage
