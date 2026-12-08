import { Link } from 'react-router-dom'
import { CurrencyDollarIcon, ArrowRightIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline'

interface Payment {
  id: string
  invoiceNumber: string
  clientName: string
  amount: number
  currency: string
  dueDate: string
  daysUntilDue: number
}

interface UpcomingPaymentsProps {
  payments: Payment[]
}

export function UpcomingPayments({ payments }: UpcomingPaymentsProps) {
  return (
    <div className="card">
      <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-navy-900 flex items-center gap-2">
            <CurrencyDollarIcon className="w-5 h-5" />
            Upcoming Payments
          </h3>
          <p className="text-sm text-navy-500">Invoices due in the next 7 days</p>
        </div>
        <Link to="/invoices?status=SENT,PENDING,OVERDUE,PARTIALLY_PAID" className="text-sm text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1">
          View all
          <ArrowRightIcon className="w-4 h-4" />
        </Link>
      </div>
      <div className="card-body pt-0">
        {payments.length === 0 ? (
          <div className="py-8 text-center">
            <CurrencyDollarIcon className="w-12 h-12 text-navy-300 mx-auto mb-3" />
            <p className="text-navy-500">No upcoming payments</p>
            <p className="text-sm text-navy-400 mt-1">All caught up!</p>
          </div>
        ) : (
          <div className="space-y-3">
            {payments.slice(0, 5).map((payment) => (
              <div key={payment.id} className="flex items-center justify-between p-3 rounded-xl hover:bg-navy-50 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-navy-900 truncate">{payment.invoiceNumber}</p>
                  <p className="text-sm text-navy-500 truncate">{payment.clientName}</p>
                </div>
                <div className="text-right ml-4">
                  <p className="font-semibold text-navy-900">
                    {payment.amount.toLocaleString(undefined, { style: 'currency', currency: payment.currency })}
                  </p>
                  <div className="flex items-center gap-1 mt-1">
                    {payment.daysUntilDue <= 0 && (
                      <ExclamationCircleIcon className="w-4 h-4 text-danger-500" aria-label="Overdue" />
                    )}
                    <span className={`text-xs font-medium ${payment.daysUntilDue <= 0 ? 'text-danger-600' : payment.daysUntilDue <= 2 ? 'text-warning-600' : 'text-success-600'}`}>
                      {payment.daysUntilDue <= 0
                        ? `${Math.abs(payment.daysUntilDue)} days overdue`
                        : `Due in ${payment.daysUntilDue} day${payment.daysUntilDue !== 1 ? 's' : ''}`}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {payments.length > 5 && (
              <Link to="/invoices" className="block text-center text-sm text-blue-600 hover:text-blue-700 font-medium py-2">
                View all {payments.length} upcoming
                <ArrowRightIcon className="w-4 h-4 inline" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}