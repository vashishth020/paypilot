import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  MagnifyingGlassIcon,
  PlusIcon
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatCurrency, formatDate, getPaymentMethodLabel } from '../../lib/utils'
import { PageLoading } from '../../components/ui/LoadingSpinner'
import { Modal } from '../../components/ui/Modal'
import { toast } from 'react-hot-toast'

interface Payment {
  id: string
  invoice: { id: string; invoiceNumber: string } | null
  client: { id: string; name: string; company?: string }
  amount: number
  currency: string
  method: string
  status: string
  reference?: string
  receivedAt: string
}

interface PaymentForm {
  invoiceId?: string
  clientId: string
  amount: number
  currency: string
  method: 'STRIPE' | 'BANK_TRANSFER' | 'CASH' | 'CHECK' | 'WIRE' | 'OTHER'
  reference: string
  notes: string
  receivedAt: string
}

export function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [invoices, setInvoices] = useState<any[]>([])
  const [clients, setClients] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 })
  const [filters, setFilters] = useState({
    search: '',
    clientId: '',
    invoiceId: '',
    method: '',
    startDate: '',
    endDate: '',
  })
  const [modalOpen, setModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<PaymentForm>({
    defaultValues: {
      amount: 0,
      currency: 'USD',
      method: 'BANK_TRANSFER',
      reference: '',
      notes: '',
      receivedAt: new Date().toISOString().split('T')[0],
    },
  })

  useEffect(() => {
    fetchPayments()
    fetchInvoices()
    fetchClients()
  }, [pagination.page, filters])

  const fetchPayments = async () => {
    try {
      setLoading(true)
      const response = await api.get<{ data: { payments: Payment[]; pagination: any } }>('/payments', {
        page: pagination.page,
        limit: pagination.limit,
        clientId: filters.clientId,
        invoiceId: filters.invoiceId,
        method: filters.method,
        startDate: filters.startDate,
        endDate: filters.endDate,
      })
      setPayments(response.data.payments)
      setPagination(prev => ({ ...prev, ...response.data.pagination }))
    } catch {
      toast.error('Failed to load payments')
    } finally {
      setLoading(false)
    }
  }

  const fetchInvoices = async () => {
    try {
      const response = await api.get<{ data: { invoices: any[] } }>('/invoices', { limit: 100, status: 'SENT,PENDING,OVERDUE,PARTIALLY_PAID' })
      setInvoices(response.data.invoices)
    } catch {}
  }

  const fetchClients = async () => {
    try {
      const response = await api.get<{ data: { clients: any[] } }>('/clients', { limit: 100, archived: false })
      setClients(response.data.clients)
    } catch {}
  }

  const openCreateModal = () => {
    reset({
      invoiceId: '',
      clientId: '',
      amount: 0,
      currency: 'USD',
      method: 'BANK_TRANSFER',
      reference: '',
      notes: '',
      receivedAt: new Date().toISOString().split('T')[0],
    })
    setModalOpen(true)
  }

  const onSubmit = async (data: PaymentForm) => {
    setSubmitting(true)
    try {
      await api.post('/payments', data)
      toast.success('Payment recorded')
      setModalOpen(false)
      fetchPayments()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to record payment')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <PageLoading />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Payments</h1>
          <p className="text-navy-600 mt-1">Track all incoming payments</p>
        </div>
        <button onClick={openCreateModal} className="btn-primary">
          <PlusIcon className="w-5 h-5" />
          Record Payment
        </button>
      </div>

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-navy-400" />
            <input type="search" placeholder="Search payments..." value={filters.search} onChange={e => setFilters(prev => ({ ...prev, search: e.target.value, page: 1 }))} className="input pl-12" />
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={filters.clientId} onChange={e => setFilters(prev => ({ ...prev, clientId: e.target.value, page: 1 }))} className="input py-2 w-48">
              <option value="">All Clients</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={filters.method} onChange={e => setFilters(prev => ({ ...prev, method: e.target.value, page: 1 }))} className="input py-2">
              <option value="">All Methods</option>
              <option value="STRIPE">Stripe</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
              <option value="CHECK">Check</option>
              <option value="WIRE">Wire</option>
              <option value="OTHER">Other</option>
            </select>
            <input type="date" value={filters.startDate} onChange={e => setFilters(prev => ({ ...prev, startDate: e.target.value }))} className="input py-2" />
            <input type="date" value={filters.endDate} onChange={e => setFilters(prev => ({ ...prev, endDate: e.target.value }))} className="input py-2" />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Invoice</th>
                <th>Client</th>
                <th className="text-right">Amount</th>
                <th>Method</th>
                <th>Status</th>
                <th>Reference</th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-500">No payments recorded</td></tr>
              ) : (
                payments.map(p => (
                  <tr key={p.id}>
                    <td>{formatDate(p.receivedAt)}</td>
                    <td>{p.invoice ? <Link to={`/invoices/${p.invoice.id}`} className="text-blue-600 hover:underline">{p.invoice.invoiceNumber}</Link> : '-'}</td>
                    <td><Link to={`/clients/${p.client.id}`} className="font-medium text-navy-900 hover:text-blue-600">{p.client.name}</Link></td>
                    <td className="text-right font-medium text-success-600">{formatCurrency(p.amount, p.currency)}</td>
                    <td><span className="badge badge-gray">{getPaymentMethodLabel(p.method)}</span></td>
                    <td><span className="badge badge-success">{p.status}</span></td>
                    <td>{p.reference || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {pagination.totalPages > 1 && (
          <div className="card-footer flex items-center justify-between">
            <p className="text-sm text-navy-600">Showing {(pagination.page - 1) * pagination.limit + 1} to {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}</p>
            <div className="flex gap-2">
              <button onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))} disabled={pagination.page === 1} className="btn-secondary btn-sm">Previous</button>
              <button onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))} disabled={pagination.page === pagination.totalPages} className="btn-secondary btn-sm">Next</button>
            </div>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Payment" size="lg">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="label">Invoice (optional)</label>
            <select {...register('invoiceId')} className="input">
              <option value="">Select invoice or leave blank for general payment</option>
              {invoices.map(inv => <option key={inv.id} value={inv.id}>{inv.invoiceNumber} - {inv.client.name} ({formatCurrency(inv.amount, inv.currency)})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Client *</label>
              <select {...register('clientId', { required: 'Client is required' })} className="input">
                <option value="">Select client</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {errors.clientId && <p className="mt-1 text-sm text-danger-600">{errors.clientId.message}</p>}
            </div>
            <div>
              <label className="label">Amount *</label>
              <input type="number" step="0.01" min="0.01" {...register('amount', { required: 'Amount is required', valueAsNumber: true })} className="input" />
              {errors.amount && <p className="mt-1 text-sm text-danger-600">{errors.amount.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Currency</label>
              <select {...register('currency')} className="input"><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select>
            </div>
            <div>
              <label className="label">Method *</label>
              <select {...register('method')} className="input">
                <option value="STRIPE">Stripe</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="CHECK">Check</option>
                <option value="WIRE">Wire Transfer</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Date *</label>
              <input type="date" {...register('receivedAt', { required: 'Date is required' })} className="input" />
            </div>
            <div>
              <label className="label">Reference</label>
              <input {...register('reference')} className="input" placeholder="Transaction ID, check #, etc." />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea {...register('notes')} className="input" rows={3} />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">{submitting ? 'Recording...' : 'Record Payment'}</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}