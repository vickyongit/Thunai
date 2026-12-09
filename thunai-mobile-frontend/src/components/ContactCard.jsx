import React from 'react'
import { getPriorityLabel } from '../utils/contactValidation.js'
import Badge from './Badge.jsx'
import Button from './Button.jsx'

export default function ContactCard({
  contact,
  isTesting = false,
  testingAny = false,
  isConfirming = false,
  onEdit,
  onDelete,
  onTestAlert,
  onConfirmConsent,
}) {
  const name = contact?.name || 'Trusted Contact'
  const priorityLabel = getPriorityLabel(contact?.priority)
  const priorityVariant =
    Number(contact?.priority) === 1
      ? 'taken'
      : Number(contact?.priority) === 2
        ? 'pending'
        : 'neutral'
  const hasConsent = Boolean(contact?.consent_confirmed)
  const notifyOnMissed = contact?.notify_on_missed !== false

  return (
    <article
      aria-label={`${name}, ${priorityLabel}`}
      className="elder-card bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-sm space-y-4"
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-xl font-bold text-slate-900 break-words">{name}</h2>
          <Badge variant={priorityVariant}>{priorityLabel}</Badge>
          {hasConsent ? (
            <Badge variant="taken">Consent confirmed</Badge>
          ) : (
            <Badge variant="pending">Permission needed</Badge>
          )}
        </div>

        {contact?.relationship && (
          <p className="text-base text-slate-700 capitalize">{contact.relationship}</p>
        )}

        {contact?.phone && (
          <p className="text-base font-semibold text-slate-900 tabular-nums break-all">
            {contact.phone}
          </p>
        )}

        <p className="text-sm text-slate-700">
          {!hasConsent
            ? 'Alerts are paused until consent is confirmed.'
            : notifyOnMissed
              ? 'Gets missed-dose alerts'
              : 'Missed-dose alerts turned off'}
        </p>
      </div>

      {!hasConsent && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 space-y-2.5">
          <p className="text-sm font-medium text-amber-900">
            Alerts are not sent until this person&apos;s permission is confirmed.
          </p>
          <Button
            variant="secondary"
            size="md"
            fullWidth
            loading={isConfirming}
            disabled={isConfirming || testingAny}
            aria-label={`Confirm permission (${name})`}
            onClick={() => onConfirmConsent?.(contact)}
          >
            {isConfirming ? 'Confirming…' : 'Confirm permission'}
          </Button>
        </div>
      )}

      <div className="pt-2 border-t border-slate-100 space-y-2">
        <Button
          variant="secondary"
          size="md"
          fullWidth
          loading={isTesting}
          disabled={testingAny || !hasConsent || isConfirming}
          aria-label={`Send test alert (${name})`}
          onClick={() => onTestAlert?.(contact)}
        >
          {isTesting ? 'Sending test alert…' : 'Send test alert'}
        </Button>

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            size="md"
            disabled={isTesting || isConfirming}
            aria-label={`Edit (${name})`}
            onClick={() => onEdit?.(contact)}
          >
            Edit
          </Button>
          <Button
            variant="danger"
            size="md"
            disabled={isTesting || isConfirming}
            aria-label={`Delete (${name})`}
            onClick={() => onDelete?.(contact)}
          >
            Delete
          </Button>
        </div>
      </div>
    </article>
  )
}
