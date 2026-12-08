import { useState, useEffect } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { api } from '../../lib/api'
import { formatCurrency, formatDate } from '../../lib/utils'
import { toast } from 'react-hot-toast'
import { PageLoading } from '../../components/ui/LoadingSpinner'
import { Modal } from '../../components/ui/Modal'
import {
  CreditCardIcon,
  ArrowPathIcon,
  CalendarIcon,
  InformationCircleIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  DocumentTextIcon
} from '@heroicons/react/24/outline'

interface Subscription {
  id: string
  plan: string
  status: string
  currentPeriodEnd: string
  cancelAtPeriodEnd: boolean
  stripeSubscriptionId?: string
}

interface Usage {
  invoicesThisMonth: number
  clients: number
  aiMessagesThisMonth: number
  emailSentThisMonth: number
}

interface Limits {
  invoicesPerMonth: number
  maxClients: number
  aiMessagesPerMonth: number
  emailsPerMonth: number
  teamMembers: number
}

interface BillingHistoryItem {
  id: string
  amount: number
  currency: string
  description: string
  status: string
  createdAt: string
  invoicePdfUrl?: string
}

export function BillingPage() {
  const { subscription: authSubscription } = useAuth()
  const [subscription, setSubscription] = useState<Subscription | null>(authSubscription)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [limits, setLimits] = useState<Limits | null>(null)
  const [history, setHistory] = useState<BillingHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [portalLoading, setPortalLoading] = useState(false)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    if (subscription) setSubscription(subscription)
  }, [authSubscription])

  useEffect(() => {
    fetchBillingData()
  }, [])

  const fetchBillingData = async () => {
    try {
      setLoading(true)
      const [subRes, usageRes, limitsRes, historyRes] = await Promise.all([
        api.get<{ data: { subscription: Subscription } }>('/subscription'),
        api.get<{ data: { usage: Usage } }>('/subscription/usage'),
        api.get<{ data: { limits: Limits } }>('/subscription/limits'),
        api.get<{ data: { history: BillingHistoryItem[] } }>('/subscription/history', { limit: 20 }),
      ])
      setSubscription(subRes.data.subscription)
      setUsage(usageRes.data.usage)
      setLimits(limitsRes.data.limits)
      setHistory(historyRes.data.history)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load billing data')
    } finally {
      setLoading(false)
    }
  }

  const handleOpenPortal = async () => {
    setPortalLoading(true)
    try {
      const response = await api.post<{ data: { url: string } }>('/subscription/portal', {})
      window.location.href = response.data.url
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to open billing portal')
    } finally {
      setPortalLoading(false)
    }
  }

  const handleCancelSubscription = async () => {
    setCancelling(true)
    try {
      await api.post('/subscription/cancel', {})
      toast.success('Subscription will be cancelled at period end')
      setCancelModalOpen(false)
      fetchBillingData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to cancel subscription')
    } finally {
      setCancelling(false)
    }
  }

  const handleReactivateSubscription = async () => {
    setCancelling(true)
    try {
      await api.post('/subscription/reactivate', {})
      toast.success('Subscription reactivated')
      fetchBillingData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to reactivate subscription')
    } finally {
      setCancelling(false)
    }
  }

  if (loading) return <PageLoading />

  const planLabels: Record<string, string> = {
    STARTER: 'Starter',
    PROFESSIONAL: 'Professional',
    ENTERPRISE: 'Enterprise',
  }

  const planColors: Record<string, string> = {
    STARTER: 'bg-gray-100 text-gray-700',
    PROFESSIONAL: 'bg-blue-100 text-blue-700',
    ENTERPRISE: 'bg-violet-100 text-violet-700',
  }

  const statusColors: Record<string, string> = {
    ACTIVE: 'badge-success',
    PAST_DUE: 'badge-warning',
    CANCELED: 'badge-danger',
    TRIALING: 'badge-blue',
    INCOMPLETE: 'badge-gray',
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Billing</h1>
        <p className="text-navy-600 mt-1">Manage your subscription and billing details</p>
      </div>

      {/* Current Plan */}
      {subscription && (
        <div className="card p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${planColors[subscription.plan] || 'bg-gray-100'}`}>
                <CreditCardIcon className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-navy-900">{planLabels[subscription.plan] || subscription.plan} Plan</h2>
                <p className="text-navy-600">Current subscription</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`${statusColors[subscription.status] || 'badge-gray'}`}>{subscription.status}</span>
              {subscription.cancelAtPeriodEnd && (
                <span className="badge badge-warning flex items-center gap-1">
                  <ExclamationTriangleIcon className="w-3 h-3" />
                  Cancelling at period end
                </span>
              )}
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 bg-navy-50 rounded-xl">
              <p className="text-sm text-navy-600">Renewal Date</p>
              <p className="text-lg font-semibold text-navy-900 flex items-center gap-1">
                <CalendarIcon className="w-5 h-5" />
                {formatDate(subscription.currentPeriodEnd)}
              </p>
            </div>
            <div className="p-4 bg-navy-50 rounded-xl">
              <p className="text-sm text-navy-600">Status</p>
              <p className="text-lg font-semibold text-navy-900 capitalize">{subscription.status.toLowerCase().replace('_', ' ')}</p>
            </div>
            {subscription.stripeSubscriptionId && (
              <div className="p-4 bg-navy-50 rounded-xl">
                <p className="text-sm text-navy-600">Stripe Subscription ID</p>
                <p className="text-sm font-mono text-navy-700 truncate">{subscription.stripeSubscriptionId}</p>
              </div>
            )}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={handleOpenPortal} disabled={portalLoading} className="btn-primary">
              {portalLoading ? 'Opening...' : 'Manage Billing'}
            </button>
            {subscription.status === 'ACTIVE' || subscription.status === 'TRIALING' ? (
              subscription.cancelAtPeriodEnd ? (
                <button onClick={handleReactivateSubscription} disabled={cancelling} className="btn-success">
                  <ArrowPathIcon className="w-4 h-4" /> Reactivate
                </button>
              ) : (
                <button onClick={() => setCancelModalOpen(true)} className="btn-secondary text-danger-600 border-danger-300 hover:bg-danger-50">
                  Cancel Subscription
                </button>
              )
            ) : subscription.status === 'PAST_DUE' ? (
              <button onClick={handleOpenPortal} className="btn-warning">
                <ExclamationTriangleIcon className="w-4 h-4" /> Update Payment Method
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* Usage Limits */}
      {usage && limits && (
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-navy-900 mb-6">Usage This Month</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <UsageBar
              label="Invoices"
              used={usage.invoicesThisMonth}
              limit={limits.invoicesPerMonth}
              icon={<DocumentTextIcon className="w-5 h-5" />}
            />
            <UsageBar
              label="Clients"
              used={usage.clients}
              limit={limits.maxClients}
              icon={<InformationCircleIcon className="w-5 h-5" />}
            />
            <UsageBar
              label="AI Messages"
              used={usage.aiMessagesThisMonth}
              limit={limits.aiMessagesPerMonth}
              icon={<InformationCircleIcon className="w-5 h-5" />}
            />
            <UsageBar
              label="Emails Sent"
              used={usage.emailSentThisMonth}
              limit={limits.emailsPerMonth}
              icon={<InformationCircleIcon className="w-5 h-5" />}
            />
          </div>
        </div>
      )}

      {/* Plan Features */}
      <div className="card p-6">
        <h3 className="text-lg font-semibold text-navy-900 mb-6">Plan Features</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { name: 'Starter', price: '$0/mo', color: 'gray', features: ['Up to 50 invoices/month', 'Up to 100 clients', '10 AI messages/month', '500 emails/month', 'Email support'] },
            { name: 'Professional', price: '$29/mo', color: 'blue', features: ['Up to 500 invoices/month', 'Up to 1,000 clients', '100 AI messages/month', '5,000 emails/month', 'Priority support', 'Custom reminder rules', 'Team members (3)', 'Stripe payment links'] },
            { name: 'Enterprise', price: '$99/mo', color: 'violet', features: ['Unlimited invoices', 'Unlimited clients', 'Unlimited AI messages', 'Unlimited emails', '24/7 phone support', 'Custom integrations', 'Unlimited team members', 'White-label emails', 'Dedicated account manager', 'SLA guarantee'] },
          ].map(plan => (
            <div key={plan.name} className={`relative p-6 rounded-2xl border-2 ${plan.name === (subscription?.plan || '') ? `border-${plan.color}-500 bg-${plan.color}-50` : 'border-navy-200'}`}>
              {plan.name === subscription?.plan && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className={`badge badge-${plan.color}`}>Current Plan</span>
                </div>
              )}
              <h4 className="text-xl font-bold text-navy-900">{plan.name}</h4>
              <p className="text-3xl font-bold text-navy-900 mt-2">{plan.price}</p>
              <ul className="mt-6 space-y-3">
                {plan.features.map((feature, i) => (
                  <li key={i} className="flex items-center gap-2 text-navy-700">
                    <CheckCircleIcon className="w-5 h-5 text-success-600 flex-shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Billing History */}
      <div className="card">
        <div className="card-header">
          <h3 className="text-lg font-semibold text-navy-900">Billing History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th className="text-right">Amount</th>
                <th>Status</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-12 text-center text-navy-500">No billing history</td></tr>
              ) : (
                history.map(item => (
                  <tr key={item.id}>
                    <td>{formatDate(item.createdAt)}</td>
                    <td className="font-medium">{item.description}</td>
                    <td className="text-right font-medium">{formatCurrency(item.amount, item.currency)}</td>
                    <td><span className={`badge badge-${item.status === 'succeeded' ? 'success' : item.status === 'failed' ? 'danger' : 'warning'}`}>{item.status}</span></td>
                    <td>
                      {item.invoicePdfUrl && (
                        <a href={item.invoicePdfUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline text-sm">
                          View Receipt
                        </a>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cancel Modal */}
      <Modal open={cancelModalOpen} onClose={() => setCancelModalOpen(false)} title="Cancel Subscription" size="md">
        <div className="space-y-4">
          <div className="flex gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
            <ExclamationTriangleIcon className="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-amber-900">Your subscription will remain active until the end of the billing period.</p>
              <p className="text-sm text-amber-700 mt-1">You'll lose access to {planLabels[subscription?.plan || '']} features on {subscription?.currentPeriodEnd ? formatDate(subscription.currentPeriodEnd) : 'the renewal date'}.</p>
            </div>
          </div>
          <p className="text-navy-600">Are you sure you want to cancel your subscription?</p>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button onClick={() => setCancelModalOpen(false)} className="btn-secondary">Keep Subscription</button>
            <button onClick={handleCancelSubscription} disabled={cancelling} className="btn-danger">{cancelling ? 'Cancelling...' : 'Cancel Subscription'}</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function UsageBar({ label, used, limit, icon }: { label: string; used: number; limit: number; icon: React.ReactNode }) {
  const percent = limit === -1 ? 0 : Math.min(100, Math.round((used / limit) * 100))
  const isUnlimited = limit === -1
  const isOverLimit = used > limit && limit !== -1

  return (
    <div className="p-4 bg-navy-50 rounded-xl">
      <div className="flex items-center gap-2 text-navy-600 mb-2">
        <span className="text-navy-400">{icon}</span>
        <span className="font-medium">{label}</span>
      </div>
      <div className="flex items-baseline gap-1 mb-2">
        <span className="text-2xl font-bold text-navy-900">{used.toLocaleString()}</span>
        <span className="text-navy-500">/ {isUnlimited ? '∞' : limit.toLocaleString()}</span>
      </div>
      {!isUnlimited && (
        <div className="h-2 bg-navy-200 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${isOverLimit ? 'bg-danger-500' : percent > 80 ? 'bg-warning-500' : 'bg-blue-600'}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {isUnlimited && <p className="text-sm text-success-600">Unlimited</p>}
    </div>
  )
}