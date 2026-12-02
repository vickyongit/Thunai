import React from 'react'
import { Link } from 'react-router-dom'

function Footer() {
  return (
    <footer className="border-t border-gray-200 bg-white mt-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-600">
        <span>THUNAI — General wellness companion, not medical advice.</span>
        <div className="flex items-center gap-4">
          <Link to="/privacy" className="hover:text-primary-600 hover:underline font-medium">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-primary-600 hover:underline font-medium">
            Terms of Service
          </Link>
        </div>
      </div>
    </footer>
  )
}

export default Footer
