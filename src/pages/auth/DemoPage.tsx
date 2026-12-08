import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { useAuth } from '../../contexts/AuthContext'
import { toast } from 'react-hot-toast'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import {
  ArrowRightOnRectangleIcon,
  MagnifyingGlassIcon,
  ShieldCheckIcon,
  BoltIcon,
  SparklesIcon,
  UsersIcon,
  DocumentTextIcon,
  CurrencyDollarIcon,
  BellIcon,
  ChartBarIcon,
  Cog6ToothIcon,
  ChevronRightIcon,
  CreditCardIcon
} from '@heroicons/react/24/outline'

interface DemoCreateResponse {
  email: string
  password: string
  organizationId: string
}

interface DemoCreateApiResponse {
  data: DemoCreateResponse
}

export function DemoPage() {
  const { signIn } = useAuth()
  const [creating, setCreating] = useState(false)
  const [demoData, setDemoData] = useState<DemoCreateResponse | null>(null)

  const handleCreateDemo = async () => {
    setCreating(true)
    try {
      const response = await api.post<DemoCreateApiResponse>('/demo/create', {})
      const data = response.data || response
      setDemoData(data)
      toast.success('Demo workspace created!')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create demo')
    } finally {
      setCreating(false)
    }
  }

  const handleLoginDemo = () => {
    if (!demoData) return
    // Store demo credentials and redirect to sign-in
    localStorage.setItem('demo_credentials', JSON.stringify(demoData))
    signIn()
  }

  const features = [
    { icon: UsersIcon, title: '5 Sample Clients', desc: 'Realistic client profiles with contacts, billing addresses, and payment history' },
    { icon: DocumentTextIcon, title: '12 Invoices', desc: 'Mix of paid, pending, overdue, and partially paid invoices with line items' },
    { icon: CurrencyDollarIcon, title: '8 Payments', desc: 'Recorded payments across multiple methods (Stripe, bank transfer, check)' },
    { icon: BellIcon, title: '3 Reminder Rules', desc: 'Pre-configured rules: 3 days before due, on due date, 7 days overdue' },
    { icon: SparklesIcon, title: 'AI Messages', desc: 'Generated reminders and reply suggestions with different tones' },
    { icon: ChartBarIcon, title: 'Dashboard Data', desc: 'Real metrics, charts, aging reports, and activity feed populated' },
    { icon: Cog6ToothIcon, title: 'Settings Configured', desc: 'Business profile, notifications, and integrations ready to explore' },
    { icon: ShieldCheckIcon, title: 'Full Access', desc: 'All features unlocked - Professional plan trial for 14 days' },
  ]

  return (
    <div className="min-h-screen bg-gradient-to-b from-navy-50 to-white">
      <header className="px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link to="/" className="text-xl font-bold text-navy-900">PayPilot</Link>
          <Link to="/login" className="text-navy-600 hover:text-navy-900 font-medium">Sign In</Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12 sm:py-20">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-violet-100 text-violet-700 rounded-full text-sm font-medium mb-6">
            <SparklesIcon className="w-4 h-4" /> Try PayPilot Instantly - No Credit Card Required
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold text-navy-900 mb-6">
            Explore a Fully Loaded Demo Workspace
          </h1>
          <p className="text-lg text-navy-600 mb-8">
            Get instant access to a pre-populated PayPilot account with realistic clients, invoices, payments,
            and AI-generated reminders. See the full power of the platform in seconds.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              onClick={handleCreateDemo}
              disabled={creating || !!demoData}
              className="btn-primary text-lg px-8 py-3"
            >
              {creating ? (
                <><LoadingSpinner size="sm" className="mr-2" />Creating Demo...</>
              ) : demoData ? (
                'Demo Created!'
              ) : (
                <><SparklesIcon className="w-5 h-5 mr-2" />Create Free Demo Workspace</>
              )}
            </button>
            {demoData && (
              <button
                onClick={handleLoginDemo}
                disabled={creating}
                className="btn-secondary text-lg px-8 py-3"
              >
                {creating ? (
                  <><LoadingSpinner size="sm" className="mr-2" />Logging In...</>
                ) : (
                  <><ArrowRightOnRectangleIcon className="w-5 h-5 mr-2" />Enter Demo Workspace</>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Demo Credentials */}
        {demoData && (
          <div className="max-w-md mx-auto mb-12 p-6 bg-navy-900 rounded-2xl text-white">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <MagnifyingGlassIcon className="w-5 h-5" />
              Your Demo Credentials
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-navy-300">Email</span>
                <code className="bg-navy-800 px-2 py-1 rounded">{demoData.email}</code>
              </div>
              <div className="flex justify-between">
                <span className="text-navy-300">Password</span>
                <code className="bg-navy-800 px-2 py-1 rounded">{demoData.password}</code>
              </div>
            </div>
            <p className="mt-4 text-sm text-navy-400 text-center">
              Click "Enter Demo Workspace" above or use these credentials on the login page.
            </p>
          </div>
        )}

        {/* What's Included */}
        <div className="mb-16">
          <h2 className="text-2xl sm:text-3xl font-bold text-navy-900 text-center mb-4">What's Included in the Demo</h2>
          <p className="text-navy-600 text-center max-w-2xl mx-auto mb-10">
            Every demo workspace comes pre-loaded with realistic data so you can explore all features immediately.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature, i) => (
              <div key={i} className="card p-6 hover:shadow-lg transition-shadow">
                <div className="w-12 h-12 bg-violet-100 rounded-xl flex items-center justify-center mb-4">
                  <feature.icon className="w-6 h-6 text-violet-600" />
                </div>
                <h3 className="font-semibold text-navy-900 mb-2">{feature.title}</h3>
                <p className="text-sm text-navy-600">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Pages You Can Explore */}
        <div className="mb-16">
          <h2 className="text-2xl sm:text-3xl font-bold text-navy-900 text-center mb-4">Pages to Explore</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {[
              { icon: ChartBarIcon, title: 'Dashboard', desc: 'Real-time metrics, charts, upcoming payments & reminders, activity feed', href: '/dashboard' },
              { icon: UsersIcon, title: 'Clients', desc: 'Searchable client list with balances, payment behavior, and detail views', href: '/clients' },
              { icon: DocumentTextIcon, title: 'Invoices', desc: 'Full invoice lifecycle - create, send, track, record payments, PDF preview', href: '/invoices' },
              { icon: CurrencyDollarIcon, title: 'Payments', desc: 'Payment tracking with filters, manual entry, and Stripe integration', href: '/payments' },
              { icon: BellIcon, title: 'Reminders', desc: 'Automated reminder rules & scheduled jobs with tone customization', href: '/reminders' },
              { icon: SparklesIcon, title: 'AI Assistant', desc: 'Generate reminders, classify replies, create response suggestions', href: '/ai' },
              { icon: ChartBarIcon, title: 'Analytics', desc: 'Revenue trends, aging reports, client payment history, exports', href: '/analytics' },
              { icon: Cog6ToothIcon, title: 'Settings', desc: 'Business profile, notifications, security, integrations, billing', href: '/settings' },
              { icon: CreditCardIcon, title: 'Billing', desc: 'Subscription management, usage limits, billing history, Stripe portal', href: '/settings/billing' },
            ].map((page, i) => (
              <div key={i} className="card p-6 hover:shadow-lg transition-shadow">
                <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mb-4">
                  <page.icon className="w-6 h-6 text-blue-600" />
                </div>
                <h3 className="font-semibold text-navy-900 mb-1">{page.title}</h3>
                <p className="text-sm text-navy-600 mb-4">{page.desc}</p>
                <button
                  onClick={() => {
                    if (demoData) {
                      localStorage.setItem('demo_credentials', JSON.stringify(demoData))
                      signIn()
                    }
                  }}
                  disabled={!demoData}
                  className="text-blue-600 hover:text-blue-700 font-medium text-sm flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Explore <ChevronRightIcon className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* How it Works */}
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="text-2xl sm:text-3xl font-bold text-navy-900 mb-4">How the Demo Works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
            {[
              { step: '01', title: 'Create Workspace', desc: 'Click the button above to instantly generate a demo organization with sample data' },
              { step: '02', title: 'Explore Freely', desc: 'Navigate all pages, create test invoices, trigger reminders, try AI features' },
              { step: '03', title: 'Start Your Trial', desc: 'Love what you see? Convert to a 14-day free trial with one click' },
            ].map((item, i) => (
              <div key={i} className="relative pl-12">
                <span className="absolute left-0 top-0 text-3xl font-bold text-violet-200">{item.step}</span>
                <h3 className="font-semibold text-navy-900">{item.title}</h3>
                <p className="text-sm text-navy-600 mt-1">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* CTA */}
        <div className="mt-16 text-center">
          <div className="inline-flex items-center gap-3 px-6 py-3 bg-navy-900 text-white rounded-xl">
            <BoltIcon className="w-5 h-5" />
            <span className="font-medium">Ready to try it? Create your demo workspace now →</span>
          </div>
        </div>
      </main>

      <footer className="px-6 py-8 border-t border-navy-200">
        <div className="max-w-7xl mx-auto text-center text-sm text-navy-500">
          <p>Demo workspaces expire after 7 days of inactivity. No credit card required.</p>
        </div>
      </footer>
    </div>
  )
}