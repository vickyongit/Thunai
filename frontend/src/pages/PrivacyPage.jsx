import React from 'react'
import { Link } from 'react-router-dom'

function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-sm font-semibold">
        DRAFT: have a lawyer review before launch
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Privacy Policy</h1>
          <p className="text-sm text-gray-600 mt-1">THUNAI Health Companion</p>
        </div>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">1. Data We Collect</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            When you create and use a THUNAI account, we store only the information needed to run
            reminders and family alerts: your name, email address, optional phone number, age,
            gender, language preference, medicine schedules and remarks, dose history (taken/missed),
            and the names, relationships, and phone numbers of your trusted contacts.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">2. Why We Use Your Data</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            Your information is used strictly to display your daily medicine schedule, detect missed
            doses, notify trusted contacts when you have confirmed their permission, compute adherence
            charts, and generate daily wellness habit tips.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">3. Services That Process Data</h2>
          <ul className="list-disc pl-5 text-sm text-gray-700 space-y-1">
            <li><strong>MongoDB Atlas</strong>: stores your account, schedules, logs, and settings.</li>
            <li><strong>SMS / Voice Provider (Twilio, when enabled)</strong>: delivers missed-dose alerts to trusted contacts you have confirmed.</li>
            <li><strong>Google Gemini (when enabled)</strong>: receives only aggregated adherence percentages, streak counts, time-of-day counts, language, and age band — never your name, email, phone numbers, or medicine names.</li>
            <li><strong>Hosting Provider</strong>: runs the THUNAI web server and frontend application.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">4. Retention &amp; Your Controls</h2>
          <p className="text-sm text-gray-700 leading-relaxed">
            We keep your records while your account remains active. You can download a copy of your
            data or permanently delete your account and all associated records at any time from{' '}
            <Link to="/settings" className="text-primary-600 font-semibold hover:underline">
              Settings
            </Link>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-gray-900">5. Contact</h2>
          <p className="text-sm text-gray-700">
            For privacy questions, contact:{' '}
            <span className="font-mono text-gray-800">privacy@thunai.example</span> (replace before launch).
          </p>
        </section>
      </div>
    </div>
  )
}

export default PrivacyPage
