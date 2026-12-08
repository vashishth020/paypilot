import { Outlet, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export function PublicLayout() {
  const { isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-navy-200">
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-label="Main navigation">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2" aria-label="PayPilot Home">
              <svg className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-xl font-bold text-navy-900">PayPilot</span>
            </Link>

            <div className="flex items-center gap-4">
              <Link to="/demo" className="btn-ghost text-sm hidden sm:inline-flex">
                Try Demo
              </Link>
              <Link to="/login" className="btn-ghost text-sm">
                Sign in
              </Link>
              <Link to="/register" className="btn-primary text-sm">
                Get Started
              </Link>
            </div>
          </div>
        </nav>
      </header>

      <main className="min-h-[calc(100vh-64px)]">
        <Outlet />
      </main>

      <footer className="border-t border-navy-200 bg-navy-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div>
              <h3 className="font-semibold text-navy-900 mb-4">Product</h3>
              <ul className="space-y-2 text-navy-600 text-sm">
                <li><Link to="/#features" className="hover:text-blue-600">Features</Link></li>
                <li><Link to="/#pricing" className="hover:text-blue-600">Pricing</Link></li>
                <li><Link to="/#integrations" className="hover:text-blue-600">Integrations</Link></li>
                <li><Link to="/#about" className="hover:text-blue-600">About</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-navy-900 mb-4">Resources</h3>
              <ul className="space-y-2 text-navy-600 text-sm">
                <li><a href="https://docs.paypilot.app" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Documentation</a></li>
                <li><a href="https://help.paypilot.app" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Help Center</a></li>
                <li><a href="https://blog.paypilot.app" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Blog</a></li>
                <li><a href="https://docs.paypilot.app/api" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">API Reference</a></li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-navy-900 mb-4">Company</h3>
              <ul className="space-y-2 text-navy-600 text-sm">
                <li><a href="https://paypilot.app/careers" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Careers</a></li>
                <li><a href="https://paypilot.app/press" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Press</a></li>
                <li><a href="https://paypilot.app/contact" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Contact</a></li>
                <li><a href="https://paypilot.app/partners" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Partners</a></li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-navy-900 mb-4">Legal</h3>
              <ul className="space-y-2 text-navy-600 text-sm">
                <li><a href="https://paypilot.app/privacy" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Privacy Policy</a></li>
                <li><a href="https://paypilot.app/terms" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Terms of Service</a></li>
                <li><a href="https://paypilot.app/cookies" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Cookie Policy</a></li>
                <li><a href="https://paypilot.app/security" target="_blank" rel="noopener noreferrer" className="hover:text-blue-600">Security</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-8 pt-8 border-t border-navy-200 text-center text-navy-500 text-sm">
            <p>&copy; {new Date().getFullYear()} PayPilot. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}