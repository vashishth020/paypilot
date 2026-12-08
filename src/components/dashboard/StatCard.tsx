import { ArrowTrendingUpIcon, ArrowTrendingDownIcon } from '@heroicons/react/24/outline'

interface StatCardProps {
  label: string
  value: string
  icon: React.ComponentType<{ className?: string }>
  color: 'blue' | 'success' | 'warning' | 'danger' | 'violet'
  trend?: { value: number; label: string }
  subValue?: string
}

const iconColors = {
  blue: 'bg-blue-100 text-blue-600',
  success: 'bg-success-100 text-success-600',
  warning: 'bg-warning-100 text-warning-600',
  danger: 'bg-danger-100 text-danger-600',
  violet: 'bg-violet-100 text-violet-600',
}

export function StatCard({ label, value, icon: Icon, color, trend, subValue }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className="flex items-start justify-between">
        <div>
          <p className="stat-label">{label}</p>
          <p className="stat-value">{value}</p>
          {subValue && (
            <p className="text-sm text-navy-500 mt-1">{subValue}</p>
          )}
        </div>
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${iconColors[color]}`}>
          <Icon className="w-6 h-6" aria-hidden="true" />
        </div>
      </div>
      {trend && (
        <div className="stat-trend">
          {trend.value >= 0 ? (
            <ArrowTrendingUpIcon className="w-5 h-5 text-success-500" aria-hidden="true" />
          ) : (
            <ArrowTrendingDownIcon className="w-5 h-5 text-danger-500" aria-hidden="true" />
          )}
          <span className={`font-medium ${trend.value >= 0 ? 'text-success-600' : 'text-danger-600'}`}>
            {trend.value >= 0 ? '+' : ''}{trend.value.toFixed(1)}%
          </span>
          <span className="text-navy-500">{trend.label}</span>
        </div>
      )}
    </div>
  )
}