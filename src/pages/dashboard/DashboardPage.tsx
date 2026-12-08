import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  CurrencyDollarIcon,
  ArrowPathIcon,
  ExclamationCircleIcon,
  ClockIcon
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatCurrency } from '../../lib/utils'
import { PageLoading } from '../../components/ui/LoadingSpinner'
import { StatCard } from '../../components/dashboard/StatCard'
import { ChartWrapper } from '../../components/dashboard/ChartWrapper'
import { ActivityFeed } from '../../components/dashboard/ActivityFeed'
import { UpcomingReminders } from '../../components/dashboard/UpcomingReminders'
import { UpcomingPayments } from '../../components/dashboard/UpcomingPayments'

interface OverviewResponse {
  overview: {
    totalInvoiced: number
    totalCollected: number
    outstandingBalance: number
    overdueCount: number
    overdueAmount: number
    collectionRate: number
    currency: string
  }
  upcomingPayments: any[]
}

interface MonthlyCollectionsResponse {
  data: any[]
}

interface StatusBreakdownResponse {
  data: any[]
}

interface ActivityResponse {
  logs: any[]
}

interface RemindersResponse {
  jobs: any[]
}

export function DashboardPage() {
  const [overview, setOverview] = useState<OverviewResponse['overview'] | null>(null)
  const [monthlyCollections, setMonthlyCollections] = useState<any[]>([])
  const [statusBreakdown, setStatusBreakdown] = useState<any[]>([])
  const [recentActivity, setRecentActivity] = useState<any[]>([])
  const [upcomingReminders, setUpcomingReminders] = useState<any[]>([])
  const [upcomingPayments, setUpcomingPayments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        setLoading(true)
        const [
          overviewRes,
          monthlyRes,
          statusRes,
          activityRes,
          remindersRes,
        ] = await Promise.all([
          api.get<{ overview: any; upcomingPayments: any[] }>('/dashboard/overview'),
          api.get<MonthlyCollectionsResponse>('/dashboard/charts/monthly-collections', { months: 12 }),
          api.get<StatusBreakdownResponse>('/dashboard/charts/status-breakdown'),
          api.get<ActivityResponse>('/activity', { page: 1, limit: 10 }),
          api.get<RemindersResponse>('/reminders/jobs', { status: 'PENDING', limit: 5 }),
        ])

        setOverview(overviewRes.overview)
        setMonthlyCollections(monthlyRes.data)
        setStatusBreakdown(statusRes.data)
        setRecentActivity(activityRes.logs)
        setUpcomingReminders(remindersRes.jobs)
        setUpcomingPayments(overviewRes.upcomingPayments || [])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      } finally {
        setLoading(false)
      }
    }

    fetchDashboard()
  }, [])

  if (loading) return <PageLoading />

  if (error) {
    return (
      <div className="card p-8 text-center">
        <ExclamationCircleIcon className="w-12 h-12 text-danger-500 mx-auto mb-4" />
        <h2 className="text-xl font-semibold text-navy-900 mb-2">Failed to load dashboard</h2>
        <p className="text-navy-600 mb-4">{error}</p>
        <button onClick={() => window.location.reload()} className="btn-primary">
          Try again
        </button>
      </div>
    )
  }

  const stats = [
    {
      label: 'Total Invoiced',
      value: formatCurrency(overview?.totalInvoiced || 0, overview?.currency || 'USD'),
      icon: CurrencyDollarIcon,
      color: 'blue' as const,
    },
    {
      label: 'Total Collected',
      value: formatCurrency(overview?.totalCollected || 0, overview?.currency || 'USD'),
      icon: ArrowPathIcon,
      color: 'success' as const,
      trend: { value: overview?.collectionRate || 0, label: 'Collection rate' },
    },
    {
      label: 'Outstanding',
      value: formatCurrency(overview?.outstandingBalance || 0, overview?.currency || 'USD'),
      icon: ExclamationCircleIcon,
      color: 'warning' as const,
    },
    {
      label: 'Overdue Invoices',
      value: (overview?.overdueCount || 0).toString(),
      icon: ClockIcon,
      color: 'danger' as const,
      subValue: formatCurrency(overview?.overdueAmount || 0, overview?.currency || 'USD'),
    },
  ]

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Dashboard</h1>
          <p className="text-navy-600 mt-1">Overview of your invoice collection performance</p>
        </div>
        <div className="flex gap-3">
          <Link to="/invoices/new" className="btn-primary">
            <CurrencyDollarIcon className="w-5 h-5" />
            New Invoice
          </Link>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, index) => (
          <StatCard key={index} {...stat} />
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartWrapper
          title="Monthly Collections"
          subtitle="Revenue collected over the last 12 months"
          action={<Link to="/dashboard/reports" className="text-sm text-blue-600 hover:text-blue-700 font-medium">View report</Link>}
        >
          <MonthlyCollectionsChart data={monthlyCollections} />
        </ChartWrapper>

        <ChartWrapper
          title="Invoice Status Breakdown"
          subtitle="Current distribution of invoice statuses"
        >
          <StatusBreakdownChart data={statusBreakdown} />
        </ChartWrapper>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity */}
        <div className="lg:col-span-2">
          <ActivityFeed activities={recentActivity} />
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <UpcomingPayments payments={upcomingPayments} />
          <UpcomingReminders reminders={upcomingReminders} />
        </div>
      </div>
    </div>
  )
}

// Monthly Collections Chart Component
function MonthlyCollectionsChart({ data }: { data: any[] }) {
  if (!data.length) {
    return (
      <div className="h-64 flex items-center justify-center">
        <p className="text-navy-500">No data available</p>
      </div>
    )
  }

  const maxValue = Math.max(...data.map(d => d.collected))
  const barHeight = 200

  return (
    <div className="h-64 flex items-end justify-between gap-3 px-2">
      {data.map((item, index) => (
        <div key={index} className="flex-1 flex flex-col items-center gap-2 min-w-0">
          <div
            className="w-full bg-blue-600 rounded-t transition-all duration-300 hover:bg-blue-700"
            style={{
              height: `${Math.max((item.collected / maxValue) * barHeight, 4)}px`,
              minHeight: item.collected > 0 ? '4px' : '0',
            }}
            title={`${item.month}: ${item.collected.toLocaleString()}`}
          />
          <span className="text-xs text-navy-500 text-center w-16">{item.month}</span>
        </div>
      ))}
    </div>
  )
}

// Status Breakdown Chart Component
function StatusBreakdownChart({ data }: { data: any[] }) {
  if (!data.length) {
    return (
      <div className="h-64 flex items-center justify-center">
        <p className="text-navy-500">No data available</p>
      </div>
    )
  }

  const total = data.reduce((sum, d) => sum + d.count, 0)
  const colors = {
    PAID: 'success',
    OVERDUE: 'danger',
    PARTIALLY_PAID: 'warning',
    SENT: 'blue',
    PENDING: 'violet',
    DRAFT: 'gray',
    CANCELLED: 'gray',
  }

  const statusLabels: Record<string, string> = {
    PAID: 'Paid',
    OVERDUE: 'Overdue',
    PARTIALLY_PAID: 'Partial',
    SENT: 'Sent',
    PENDING: 'Pending',
    DRAFT: 'Draft',
    CANCELLED: 'Cancelled',
  }

  return (
    <div className="h-64 flex flex-col">
      <div className="flex-1 flex items-center justify-center relative">
        <svg className="w-48 h-48" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke="#e5e7eb"
            strokeWidth="16"
          />
          {data.reduce((acc, item) => {
            const percentage = (item.count / total) * 100
            const angle = (percentage / 100) * 360
            const startAngle = acc
            const endAngle = acc + angle
            const startRadians = (startAngle - 90) * (Math.PI / 180)
            const endRadians = (endAngle - 90) * (Math.PI / 180)

            const x1 = 50 + 40 * Math.cos(startRadians)
            const y1 = 50 + 40 * Math.sin(startRadians)
            const x2 = 50 + 40 * Math.cos(endRadians)
            const y2 = 50 + 40 * Math.sin(endRadians)

            const largeArc = angle > 180 ? 1 : 0

            return (
              <>
                <path
                  key={item.status}
                  d={`M ${x1} ${y1} A 40 40 0 ${largeArc} 1 ${x2} ${y2}`}
                  fill="none"
                  stroke={`var(--color-${colors[item.status as keyof typeof colors] || 'gray'}-500)`}
                  strokeWidth="16"
                  strokeLinecap="round"
                />
              </>
            )
          }, 0)}
        </svg>
      </div>
      <div className="flex flex-wrap justify-center gap-4 mt-4">
        {data.map((item) => (
          <div key={item.status} className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full"
              style={{ backgroundColor: `var(--color-${colors[item.status as keyof typeof colors] || 'gray'}-500)` }}
            />
            <span className="text-sm text-navy-700">
              {statusLabels[item.status] || item.status} ({(item.count / total * 100).toFixed(0)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}