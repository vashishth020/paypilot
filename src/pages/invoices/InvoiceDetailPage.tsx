import { useState, useEffect } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  ArrowLeftIcon,
  PencilIcon,
  TrashIcon,
  PaperAirplaneIcon,
  CurrencyDollarIcon,
  DocumentArrowDownIcon,
  ExclamationCircleIcon,
  ClockIcon,
  ArrowPathIcon
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatCurrency, formatDate, getStatusLabel, getStatusColor } from '../../lib/utils'
import { PageLoading } from '../../components/ui/LoadingSpinner'
import { Modal } from '../../components/ui/Modal'
import { toast } from 'react-hot-toast'

interface Invoice {
  id: string
  invoiceNumber: string
  client: { id: string; name: string; company?: string; email: string }
  status: string
  issueDate: string
  dueDate: string
  amount: number
  currency: string
  notes?: string
  paymentTerms: number
  items: Array<{ id: string; description: string; quantity: number; unitPrice: number; amount: number }>
  payments: Array<{ id: string; amount: number; currency: string; method: string; receivedAt: string; reference?: string }>
  reminderJobs: any[]
  totalPaid: number
  outstanding: number
  isOverdue: boolean
  sentAt?: string
  paidAt?: string
  cancelledAt?: string
}

interface PaymentForm {
  amount: number
  method: 'BANK_TRANSFER' | 'CASH' | 'CHECK' | 'WIRE' | 'OTHER'
  reference: string
  notes: string
  receivedAt: string
}

export function InvoiceDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [sendModalOpen, setSendModalOpen] = useState(false)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<PaymentForm>({
    defaultValues: {
      amount: 0,
      method: 'BANK_TRANSFER',
      reference: '',
      notes: '',
      receivedAt: new Date().toISOString().split('T')[0],
    },
  })

  useEffect(() => {
    fetchInvoice()
  }, [id])

  const fetchInvoice = async () => {
    try {
      setLoading(true)
      const response = await api.get<{ data: { invoice: Invoice } }>(`/invoices/${id}`)
      setInvoice(response.data.invoice)
    } catch {
      toast.error('Failed to load invoice')
      navigate('/invoices')
    } finally {
      setLoading(false)
    }
  }

  const handleSend = async () => {
    try {
      await api.patch(`/invoices/${id}/send`, {})
      toast.success('Invoice sent')
      fetchInvoice()
      setSendModalOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to send invoice')
    }
  }

  const handleCancel = async () => {
    try {
      await api.patch(`/invoices/${id}/cancel`, {})
      toast.success('Invoice cancelled')
      fetchInvoice()
      setCancelModalOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to cancel invoice')
    }
  }

  const handleDelete = async () => {
    if (!confirm('Delete this invoice? This cannot be undone.')) return
    try {
      await api.delete(`/invoices/${id}`)
      toast.success('Invoice deleted')
      navigate('/invoices')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete invoice')
    }
  }

  const onSubmitPayment = async (data: PaymentForm) => {
    setSubmitting(true)
    try {
      await api.post(`/invoices/${id}/payments`, data)
      toast.success('Payment recorded')
      setPaymentModalOpen(false)
      fetchInvoice()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to record payment')
    } finally {
      setSubmitting(false)
    }
  }

  const openPaymentModal = () => {
    const outstanding = invoice?.outstanding || 0
    reset({
      amount: outstanding,
      method: 'BANK_TRANSFER',
      reference: '',
      notes: '',
      receivedAt: new Date().toISOString().split('T')[0],
    })
    setPaymentModalOpen(true)
  }

  if (loading) return <PageLoading />
  if (!invoice) return null

  const statusColor = getStatusColor(invoice.status)
  const canEdit = invoice.status === 'DRAFT'
  const canSend = invoice.status === 'DRAFT'
  const canCancel = !['PAID', 'CANCELLED'].includes(invoice.status)
  const canDelete = invoice.status === 'DRAFT'
  const canRecordPayment = !['PAID', 'CANCELLED'].includes(invoice.status)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/invoices" className="btn-ghost p-2" aria-label="Back to invoices">
            <ArrowLeftIcon className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-navy-900">{invoice.invoiceNumber}</h1>
              <span className={`badge badge-${statusColor}`}>{getStatusLabel(invoice.status)}</span>
              {invoice.isOverdue && invoice.status !== 'PAID' && (
                <span className="badge badge-danger">Overdue</span>
              )}
            </div>
            <p className="text-navy-600 mt-1">
              {invoice.client.name} {invoice.client.company && `· ${invoice.client.company}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSend && (
            <button onClick={() => setSendModalOpen(true)} className="btn-primary">
              <PaperAirplaneIcon className="w-5 h-5" />
              Send Invoice
            </button>
          )}
          {canRecordPayment && (
            <button onClick={openPaymentModal} className="btn-secondary">
              <CurrencyDollarIcon className="w-5 h-5" />
              Record Payment
            </button>
          )}
          {canCancel && (
            <button onClick={() => setCancelModalOpen(true)} className="btn-secondary text-warning-600">
              <ExclamationCircleIcon className="w-5 h-5" />
              Cancel Invoice
            </button>
          )}
          {canEdit && (
            <Link to={`/invoices/${id}/edit`} className="btn-secondary">
              <PencilIcon className="w-5 h-5" />
              Edit
            </Link>
          )}
          <button onClick={handleDelete} className="btn-secondary text-danger-600" disabled={!canDelete}>
            <TrashIcon className="w-5 h-5" />
            Delete
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-6">
        <div className="stat-card">
          <p className="stat-label">Invoice Amount</p>
          <p className="stat-value">{formatCurrency(invoice.amount, invoice.currency)}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Total Paid</p>
          <p className="stat-value text-success-600">{formatCurrency(invoice.totalPaid, invoice.currency)}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Outstanding</p>
          <p className="stat-value text-warning-600">{formatCurrency(invoice.outstanding, invoice.currency)}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Due Date</p>
          <p className="stat-value">{formatDate(invoice.dueDate)}</p>
          {invoice.isOverdue && (
            <p className="text-sm text-danger-600 mt-1">{Math.abs(Math.ceil((new Date().getTime() - new Date(invoice.dueDate).getTime()) / (1000 * 60 * 60 * 24)))} days overdue</p>
          )}
        </div>
      </div>

      {/* Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Invoice Details & Items */}
        <div className="lg:col-span-2 space-y-6">
          {/* Invoice Info */}
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-navy-900">Invoice Details</h3>
            </div>
            <div className="card-body space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-navy-500">Issue Date</p>
                  <p className="text-navy-900">{formatDate(invoice.issueDate)}</p>
                </div>
                <div>
                  <p className="text-sm text-navy-500">Due Date</p>
                  <p className="text-navy-900">{formatDate(invoice.dueDate)}</p>
                </div>
                <div>
                  <p className="text-sm text-navy-500">Payment Terms</p>
                  <p className="text-navy-900">{invoice.paymentTerms} days</p>
                </div>
                <div>
                  <p className="text-sm text-navy-500">Currency</p>
                  <p className="text-navy-900">{invoice.currency}</p>
                </div>
                {invoice.sentAt && (
                  <div>
                    <p className="text-sm text-navy-500">Sent At</p>
                    <p className="text-navy-900">{formatDate(invoice.sentAt)}</p>
                  </div>
                )}
                {invoice.paidAt && (
                  <div>
                    <p className="text-sm text-navy-500">Paid At</p>
                    <p className="text-navy-900 text-success-600">{formatDate(invoice.paidAt)}</p>
                  </div>
                )}
                {invoice.cancelledAt && (
                  <div>
                    <p className="text-sm text-navy-500">Cancelled At</p>
                    <p className="text-navy-900 text-danger-600">{formatDate(invoice.cancelledAt)}</p>
                  </div>
                )}
              </div>
              {invoice.notes && (
                <div className="pt-4 border-t border-navy-200">
                  <p className="text-sm text-navy-500">Notes</p>
                  <p className="text-navy-900 whitespace-pre-wrap">{invoice.notes}</p>
                </div>
              )}
            </div>
          </div>

          {/* Line Items */}
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-navy-900">Line Items</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Unit Price</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.description}</td>
                      <td className="text-right">{item.quantity}</td>
                      <td className="text-right">{formatCurrency(item.unitPrice, invoice.currency)}</td>
                      <td className="text-right font-medium">{formatCurrency(item.amount, invoice.currency)}</td>
                    </tr>
                  ))}
                  <tr className="bg-navy-50 font-semibold">
                    <td colSpan={3} className="text-right">Total</td>
                    <td className="text-right">{formatCurrency(invoice.amount, invoice.currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Payments */}
          <div className="card">
            <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h3 className="font-semibold text-navy-900">Payments ({invoice.payments.length})</h3>
              {canRecordPayment && (
                <button onClick={openPaymentModal} className="btn-primary btn-sm">
                  <CurrencyDollarIcon className="w-4 h-4" />
                  Record Payment
                </button>
              )}
            </div>
            <div className="card-body pt-0">
              {invoice.payments.length === 0 ? (
                <p className="text-center text-navy-500 py-8">No payments recorded yet</p>
              ) : (
                <div className="space-y-3">
                  {invoice.payments.map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between p-3 rounded-xl hover:bg-navy-50">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-success-100 flex items-center justify-center">
                          <ArrowPathIcon className="w-5 h-5 text-success-600" />
                        </div>
                        <div>
                          <p className="font-medium text-navy-900">{payment.method}</p>
                          <p className="text-sm text-navy-500">{formatDate(payment.receivedAt)} {payment.reference && `· ${payment.reference}`}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-success-600">{formatCurrency(payment.amount, payment.currency)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Reminder History */}
          {invoice.reminderJobs.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-navy-900">Reminder History</h3>
              </div>
              <div className="card-body pt-0">
                <div className="space-y-3">
                  {invoice.reminderJobs.map((job) => (
                    <div key={job.id} className="flex items-center justify-between p-3 rounded-xl hover:bg-navy-50">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                          <ClockIcon className="w-5 h-5 text-blue-600" />
                        </div>
                        <div>
                          <p className="font-medium text-navy-900">{job.rule.name}</p>
                          <p className="text-sm text-navy-500">{formatDate(job.scheduledFor)} · {job.rule.tone}</p>
                        </div>
                      </div>
                      <span className={`badge badge-${job.status === 'SENT' ? 'success' : job.status === 'FAILED' ? 'danger' : job.status === 'CANCELLED' ? 'gray' : 'warning'}`}>
                        {job.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Client Info & Actions */}
        <div className="space-y-6">
          {/* Client Info */}
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-navy-900">Client</h3>
            </div>
            <div className="card-body">
              <Link to={`/clients/${invoice.client.id}`} className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center">
                  <span className="text-blue-700 font-semibold">{invoice.client.name.charAt(0)}</span>
                </div>
                <div>
                  <p className="font-medium text-navy-900">{invoice.client.name}</p>
                  {invoice.client.company && <p className="text-sm text-navy-500">{invoice.client.company}</p>}
                  <p className="text-sm text-navy-500">{invoice.client.email}</p>
                </div>
              </Link>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-navy-900">Quick Actions</h3>
            </div>
            <div className="card-body space-y-3">
              {canSend && (
                <button onClick={() => setSendModalOpen(true)} className="btn-primary w-full justify-start">
                  <PaperAirplaneIcon className="w-5 h-5" />
                  Send Invoice to Client
                </button>
              )}
              {canRecordPayment && (
                <button onClick={openPaymentModal} className="btn-secondary w-full justify-start">
                  <CurrencyDollarIcon className="w-5 h-5" />
                  Record Payment
                </button>
              )}
              {canCancel && (
                <button onClick={() => setCancelModalOpen(true)} className="btn-secondary w-full justify-start text-warning-600">
                  <ExclamationCircleIcon className="w-5 h-5" />
                  Cancel Invoice
                </button>
              )}
              <Link to={`/invoices/${id}/edit`} className="btn-ghost w-full justify-start">
                <PencilIcon className="w-5 h-5" />
                Edit Invoice
              </Link>
              <Link to={`/invoices/${id}/pdf`} className="btn-ghost w-full justify-start">
                <DocumentArrowDownIcon className="w-5 h-5" />
                Download PDF
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Send Modal */}
      <Modal open={sendModalOpen} onClose={() => setSendModalOpen(false)} title="Send Invoice">
        <div className="space-y-4">
          <p className="text-navy-600">Send this invoice to <strong>{invoice.client.email}</strong>?</p>
          <p className="text-sm text-navy-500">The invoice will be marked as "Sent" and reminder scheduling will begin.</p>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button onClick={() => setSendModalOpen(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSend} className="btn-primary">Send Invoice</button>
          </div>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal open={cancelModalOpen} onClose={() => setCancelModalOpen(false)} title="Cancel Invoice">
        <div className="space-y-4">
          <p className="text-navy-600">Are you sure you want to cancel this invoice?</p>
          <p className="text-sm text-navy-500">This action cannot be undone. All scheduled reminders will be cancelled.</p>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button onClick={() => setCancelModalOpen(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleCancel} className="btn-danger">Cancel Invoice</button>
          </div>
        </div>
      </Modal>

      {/* Payment Modal */}
      <Modal open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)} title="Record Payment" size="lg">
        <form onSubmit={handleSubmit(onSubmitPayment)} className="space-y-4">
          <div>
            <label htmlFor="amount" className="label">Amount *</label>
            <input id="amount" type="number" step="0.01" min="0.01" max={invoice.outstanding} {...register('amount', { required: 'Amount is required', valueAsNumber: true, max: invoice.outstanding })} className="input" />
            {errors.amount && <p className="mt-1 text-sm text-danger-600">{errors.amount.message}</p>}
            <p className="mt-1 text-sm text-navy-500">Outstanding: {formatCurrency(invoice.outstanding, invoice.currency)}</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="method" className="label">Method *</label>
              <select id="method" {...register('method')} className="input">
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="CHECK">Check</option>
                <option value="WIRE">Wire Transfer</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="receivedAt" className="label">Date *</label>
              <input id="receivedAt" type="date" {...register('receivedAt', { required: 'Date is required' })} className="input" />
            </div>
          </div>
          <div>
            <label htmlFor="reference" className="label">Reference</label>
            <input id="reference" {...register('reference')} className="input" placeholder="Transaction ID, check number, etc." />
          </div>
          <div>
            <label htmlFor="notes" className="label">Notes</label>
            <textarea id="notes" {...register('notes')} className="input" rows={3} />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button type="button" onClick={() => setPaymentModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}