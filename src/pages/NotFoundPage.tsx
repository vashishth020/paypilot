import { Link } from 'react-router-dom'
import { HomeIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4">
      <div className="max-w-md w-full text-center">
        <h1 className="text-9xl font-bold text-blue-100">404</h1>
        <h2 className="text-2xl font-bold text-navy-900 mt-4 mb-2">Page not found</h2>
        <p className="text-navy-600 mb-8">Sorry, we couldn't find the page you're looking for.</p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link to="/dashboard" className="btn-primary">
            <HomeIcon className="w-5 h-5" aria-hidden="true" />
            Go to Dashboard
          </Link>
          <Link to="/" className="btn-secondary">
            <MagnifyingGlassIcon className="w-5 h-5" aria-hidden="true" />
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  )
}