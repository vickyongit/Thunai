import React, { useEffect, useId } from 'react'
import Button from './Button.jsx'

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(evt) {
      if (evt.key === 'Escape' && !loading) {
        onCancel?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, loading, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50"
      onClick={() => {
        if (!loading) onCancel?.()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? descId : undefined}
        onClick={(evt) => evt.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-t-3xl px-6 pt-5 pb-6 pb-safe shadow-2xl space-y-4"
      >
        <div className="w-12 h-1.5 rounded-full bg-slate-300 mx-auto" aria-hidden="true" />
        <h2 id={titleId} className="text-xl font-bold text-slate-900">
          {title}
        </h2>
        {message && (
          <p id={descId} className="text-base text-slate-700 leading-relaxed">
            {message}
          </p>
        )}
        <div className="flex flex-col gap-3 pt-2">
          <Button
            variant={confirmVariant}
            fullWidth
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
