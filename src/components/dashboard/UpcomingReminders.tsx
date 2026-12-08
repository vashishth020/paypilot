import { Link } from 'react-router-dom'
import { format, formatDistanceToNow } from 'date-fns'
import { BellIcon, ArrowRightIcon } from '@heroicons/react/24/outline'

interface Reminder {
  id: string
  invoiceNumber: string
  clientName: string
  ruleName: string
  tone: string
  scheduledFor: string
}

interface UpcomingRemindersProps {
  reminders: Reminder[]
}

const toneColors: Record<string, string> = {
  FRIENDLY: 'bg-blue-100 text-blue-700',
  PROFESSIONAL: 'bg-violet-100 text-violet-700',
  FIRM: 'bg-warning-100 text-warning-700',
  FINAL_NOTICE: 'bg-danger-100 text-danger-700',
}

export function UpcomingReminders({ reminders }: UpcomingRemindersProps) {
  return (
    <div className="card">
      <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-navy-900 flex items-center gap-2">
            <BellIcon className="w-5 h-5" />
            Upcoming Reminders
          </h3>
          <p className="text-sm text-navy-500">Scheduled reminder emails</p>
        </div>
        <Link to="/reminders" className="text-sm text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1">
          View all
          <ArrowRightIcon className="w-4 h-4" />
        </Link>
      </div>
      <div className="card-body pt-0">
        {reminders.length === 0 ? (
          <div className="py-8 text-center">
            <BellIcon className="w-12 h-12 text-navy-300 mx-auto mb-3" />
            <p className="text-navy-500">No upcoming reminders</p>
            <p className="text-sm text-navy-400 mt-1">Reminders will appear here when scheduled</p>
          </div>
        ) : (
          <div className="space-y-3">
            {reminders.slice(0, 5).map((reminder) => (
              <div key={reminder.id} className="flex items-center justify-between p-3 rounded-xl hover:bg-navy-50 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-navy-900 truncate">
                    {reminder.invoiceNumber} → {reminder.clientName}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${toneColors[reminder.tone] || 'bg-navy-100 text-navy-700'}`}
                    >
                      {reminder.tone}
                    </span>
                    <span className="text-xs text-navy-500">{reminder.ruleName}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-navy-900">
                    {formatDistanceToNow(new Date(reminder.scheduledFor), { addSuffix: true })}
                  </p>
                  <p className="text-xs text-navy-500">
                    {format(new Date(reminder.scheduledFor), 'MMM d, h:mm a')}
                  </p>
                </div>
              </div>
            ))}
            {reminders.length > 5 && (
              <Link to="/reminders" className="block text-center text-sm text-blue-600 hover:text-blue-700 font-medium py-2">
                View all {reminders.length} reminders
                <ArrowRightIcon className="w-4 h-4 inline" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}