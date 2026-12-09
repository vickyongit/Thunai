import React from 'react'
import Spinner from './Spinner.jsx'

const VARIANT_CLASSES = {
  primary:
    'bg-primary-700 text-white active:bg-primary-800 disabled:bg-primary-500/50 border border-transparent shadow-sm',
  secondary:
    'bg-white text-slate-900 active:bg-slate-100 disabled:opacity-50 border-2 border-slate-300',
  danger:
    'bg-red-700 text-white active:bg-red-800 disabled:bg-red-400 border border-transparent shadow-sm',
  ghost:
    'bg-transparent text-primary-800 active:bg-primary-50 disabled:opacity-50 border border-transparent',
}

const SIZE_CLASSES = {
  md: 'min-h-[48px] px-5 py-3 text-base',
  lg: 'min-h-[54px] px-6 py-3.5 text-lg',
}

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  fullWidth = false,
  className = '',
  onClick,
  ...rest
}) {
  const isDisabled = disabled || loading

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading ? 'true' : undefined}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2.5 rounded-2xl font-semibold transition-colors select-none cursor-pointer disabled:cursor-not-allowed ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary
      } ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading && <Spinner size="sm" inline message="Working…" />}
      <span>{children}</span>
    </button>
  )
}
