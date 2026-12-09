import React from 'react'
import Button from './Button.jsx'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface-muted flex items-center justify-center p-6 pt-safe pb-safe">
          <div
            role="alert"
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 text-center space-y-4"
          >
            <h1 className="text-2xl font-bold text-slate-900">Something went wrong</h1>
            <p className="text-base text-slate-600 leading-relaxed">
              THUNAI ran into an unexpected error. Tap below to reload safely.
            </p>
            <Button fullWidth onClick={() => window.location.reload()}>
              Reload App
            </Button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
