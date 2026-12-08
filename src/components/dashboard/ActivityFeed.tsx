import { Link } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import { ArrowRightIcon } from '@heroicons/react/24/outline'

interface Activity {
  id: string
  action: string
  entityType: string
  entityId?: string
  userName: string
  createdAt: string
  metadata?: any
}

interface ActivityFeedProps {
  activities: Activity[]
}

const actionLabels: Record<string, string> = {
  INVOICE_CREATED: 'created invoice',
  INVOICE_UPDATED: 'updated invoice',
  INVOICE_SENT: 'sent invoice',
  INVOICE_CANCELLED: 'cancelled invoice',
  INVOICE_DELETED: 'deleted invoice',
  PAYMENT_RECORDED: 'recorded payment',
  PAYMENT_CREATED: 'created payment',
  CLIENT_CREATED: 'created client',
  CLIENT_UPDATED: 'updated client',
  CLIENT_ARCHIVED: 'archived client',
  REMINDER_SENT: 'sent reminder',
  REMINDER_MANUALLY_TRIGGERED: 'triggered reminder',
  AI_REMINDER_GENERATED: 'generated AI reminder',
  USER_LOGIN: 'signed in',
  USER_REGISTERED: 'registered',
  PASSWORD_CHANGED: 'changed password',
  PROFILE_UPDATED: 'updated profile',
  ORGANIZATION_UPDATED: 'updated organization',
  BUSINESS_SETTINGS_UPDATED: 'updated business settings',
  SUBSCRIPTION_CANCEL_SCHEDULED: 'scheduled subscription cancellation',
  SUBSCRIPTION_REACTIVATED: 'reactivated subscription',
}

export function ActivityFeed({ activities }: ActivityFeedProps) {
  return (
    <div className="card">
      <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-navy-900">Recent Activity</h3>
          <p className="text-sm text-navy-500">Latest actions in your workspace</p>
        </div>
        <Link to="/activity" className="text-sm text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1">
          View all
          <ArrowRightIcon className="w-4 h-4" />
        </Link>
      </div>
      <div className="card-body pt-0">
        {activities.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-navy-500">No recent activity</p>
          </div>
        ) : (
          <div className="space-y-4">
            {activities.slice(0, 10).map((activity) => (
              <ActivityItem key={activity.id} activity={activity} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function ActivityItem({ activity }: { activity: Activity }) {
  const actionLabel = actionLabels[activity.action] || activity.action.toLowerCase().replace(/_/g, ' ')
  const entityLink = activity.entityId ? getEntityLink(activity.entityType, activity.entityId) : null

  return (
    <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-navy-50 transition-colors">
      <div className="w-10 h-10 rounded-xl bg-navy-100 flex items-center justify-center flex-shrink-0">
        <svg className="w-5 h-5 text-navy-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-navy-900">
          <span className="font-medium">{activity.userName}</span>{' '}
          {actionLabel}
          {entityLink && (
            <>
              {' '}
              <Link to={entityLink} className="font-medium text-blue-600 hover:text-blue-700">
                {activity.entityType.toLowerCase()}
              </Link>
            </>
          )}
        </p>
        <p className="text-xs text-navy-500 mt-0.5">
          {formatDistanceToNow(new Date(activity.createdAt), { addSuffix: true })}
        </p>
      </div>
    </div>
  )
}

function getEntityLink(entityType: string, entityId: string): string | null {
  switch (entityType) {
    case 'Invoice': return `/invoices/${entityId}`
    case 'Client': return `/clients/${entityId}`
    case 'Payment': return `/payments/${entityId}`
    case 'ReminderJob': return `/reminders`
    case 'AIGeneratedMessage': return `/ai`
    default: return null
  }
}