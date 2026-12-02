import React from 'react'
import { Link } from 'react-router-dom'

function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-sm font-semibold">
        DRAFT: have a lawyer review before launch
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Terms of Service</h1>
          <p className="text-sm text-gray-600 mt-1">THUNAI Health Companion</p>
        </div>

        <section className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-2">
          <h2 className="text-base font-bold text-red-900">Medical &amp; Emergency Notice</h2>
          <p className="text-sm text-red-900 leading-relaxed">
            THUNAI is <strong>not a medical device</strong> and does not provide medical advice,
            diagnosis, or treatment. Daily coach tips are general wellness and routine suggestions only.
            THUNAI is <strong>not a replacement for a doctor</strong> or pharmacist. In any medical
            emergency, call your local emergency number immediately (<strong>112 in India</strong>).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">1. Use of Service</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            By creating an account, you agree to provide accurate schedule information and keep your
            login credentials secure. You are responsible for confirming permission from any trusted
            contact before enabling missed-dose alerts to their phone number.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">2. Availability &amp; Alerts</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            Reminders, SMS messages, and voice calls depend on mobile networks, internet access, and
            third-party services and are provided on a best-effort basis. Never rely solely on
            automated alerts for critical or life-sustaining medication.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">3. Privacy &amp; Account Termination</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            See our{' '}
            <Link to="/privacy" className="text-primary-600 font-semibold hover:underline">
              Privacy Policy
            </Link>{' '}
            for details on how your data is stored and how to export or delete your account.
          </p>
        </section>
      </div>
    </div>
  )
}

export default TermsPage
