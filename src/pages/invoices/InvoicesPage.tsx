import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  PlusIcon,
  MagnifyingGlassIcon,
  DocumentTextIcon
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
  totalPaid: number
  outstanding: number
  isOverdue: boolean
  sentAt?: string
}

interface InvoiceForm {
  clientId: string
  invoiceNumber: string
  issueDate: string
  dueDate: string
  currency: string
  notes: string
  paymentTerms: number
  status: 'DRAFT' | 'SENT'
  items: Array<{ description: string; quantity: number; unitPrice: number }>
}

export function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [clients, setClients] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 })
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    clientId: '',
    sortBy: 'createdAt' as const,
    sortOrder: 'desc' as const,
  })
  const [modalOpen, setModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [items, setItems] = useState<InvoiceForm['items']>([{ description: '', quantity: 1, unitPrice: 0 }])

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm<InvoiceForm>({
    defaultValues: {
      invoiceNumber: '',
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      currency: 'USD',
      notes: '',
      paymentTerms: 30,
      status: 'DRAFT',
    },
  })

  useEffect(() => {
    fetchInvoices()
    fetchClients()
  }, [pagination.page, filters])

  const fetchInvoices = async () => {
    try {
      setLoading(true)
      const response = await api.get<{ data: { invoices: Invoice[]; pagination: any } }>('/invoices', {
        page: pagination.page,
        limit: pagination.limit,
        search: filters.search,
        status: filters.status,
        clientId: filters.clientId,
        sortBy: filters.sortBy,
        sortOrder: filters.sortOrder,
      })
      setInvoices(response.data.invoices)
      setPagination(prev => ({ ...prev, ...response.data.pagination }))
    } catch {
      toast.error('Failed to load invoices')
    } finally {
      setLoading(false)
    }
  }

  const fetchClients = async () => {
    try {
      const response = await api.get<{ data: { clients: any[] } }>('/clients', { limit: 100, archived: false })
      setClients(response.data.clients)
    } catch {
      toast.error('Failed to load clients')
    }
  }

  const openCreateModal = () => {
    setItems([{ description: '', quantity: 1, unitPrice: 0 }])
    setValue('clientId', '')
    setValue('invoiceNumber', '')
    setValue('issueDate', new Date().toISOString().split('T')[0])
    setValue('dueDate', new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
    setValue('currency', 'USD')
    setValue('notes', '')
    setValue('paymentTerms', 30)
    setValue('status', 'DRAFT')
    setModalOpen(true)
  }

  const addItem = () => setItems([...items, { description: '', quantity: 1, unitPrice: 0 }])
  const removeItem = (index: number) => setItems(items.filter((_, i) => i !== index))
  const updateItem = (index: number, field: string, value: any) => {
    setItems(items.map((item, i) => i === index ? { ...item, [field]: value } : item))
  }

  const onSubmit = async (data: InvoiceForm) => {
    setSubmitting(true)
    try {
      const payload = { ...data, items }
      await api.post('/invoices', payload)
      toast.success('Invoice created')
      setModalOpen(false)
      fetchInvoices()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create invoice')
    } finally {
      setSubmitting(false)
    }
  }

  const calculateTotal = () => {
    return items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
  }

  if (loading) return <PageLoading />

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Invoices</h1>
          <p className="text-navy-600 mt-1">Manage and track all your invoices</p>
        </div>
        <button onClick={openCreateModal} className="btn-primary">
          <PlusIcon className="w-5 h-5" />
          New Invoice
        </button>
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-navy-400" />
            <input
              type="search"
              placeholder="Search invoices..."
              value={filters.search}
              onChange={e => setFilters(prev => ({ ...prev, search: e.target.value, page: 1 }))}
              className="input pl-12"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={filters.status}
              onChange={e => setFilters(prev => ({ ...prev, status: e.target.value, page: 1 }))}
              className="input py-2"
              aria-label="Filter by status"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="SENT">Sent</option>
              <option value="PENDING">Pending</option>
              <option value="OVERDUE">Overdue</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="PAID">Paid</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            <select
              value={filters.clientId}
              onChange={e => setFilters(prev => ({ ...prev, clientId: e.target.value, page: 1 }))}
              className="input py-2 w-48"
              aria-label="Filter by client"
            >
              <option value="">All Clients</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>

            <select
              value={`${filters.sortBy},${filters.sortOrder}`}
              onChange={e => {
                const [sortBy, sortOrder] = e.target.value.split(',')
                setFilters(prev => ({ ...prev, sortBy: sortBy as any, sortOrder: sortOrder as any }))
              }}
              className="input py-2"
            >
              <option value="createdAt,desc">Newest First</option>
              <option value="createdAt,asc">Oldest First</option>
              <option value="invoiceNumber,asc">Invoice # (A-Z)</option>
              <option value="invoiceNumber,desc">Invoice # (Z-A)</option>
              <option value="dueDate,asc">Due Date (Soonest)</option>
              <option value="dueDate,desc">Due Date (Latest)</option>
              <option value="amount,desc">Amount (High-Low)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="card">
        <div className="overflow-x-auto">
          <table className="table" role="grid">
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Client</th>
                <th scope="col">Status</th>
                <th scope="col">Issue Date</th>
                <th scope="col">Due Date</th>
                <th scope="col" className="text-right">Amount</th>
                <th scope="col" className="text-right">Paid</th>
                <th scope="col" className="text-right">Outstanding</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-navy-500">
                    {filters.search || filters.status ? 'No invoices match your filters' : 'No invoices yet. Create your first invoice to get started.'}
                  </td>
                </tr>
              ) : (
                invoices.map((invoice) => (
                  <tr key={invoice.id} className={invoice.isOverdue && invoice.status !== 'PAID' ? 'bg-danger-50' : ''}>
                    <td>
                      <Link to={`/invoices/${invoice.id}`} className="font-medium text-navy-900 hover:text-blue-600">
                        {invoice.invoiceNumber}
                      </Link>
                    </td>
                    <td>
                      <Link to={`/clients/${invoice.client.id}`} className="font-medium text-navy-900 hover:text-blue-600">
                        {invoice.client.name}
                      </Link>
                      {invoice.client.company && <p className="text-sm text-navy-500">{invoice.client.company}</p>}
                    </td>
                    <td>
                      <span className={`badge badge-${getStatusColor(invoice.status)}`}>
                        {getStatusLabel(invoice.status)}
                      </span>
                      {invoice.isOverdue && invoice.status !== 'PAID' && (
                        <span className="badge badge-danger ml-1">Overdue</span>
                      )}
                    </td>
                    <td>{formatDate(invoice.issueDate)}</td>
                    <td>{formatDate(invoice.dueDate)}</td>
                    <td className="text-right">{formatCurrency(invoice.amount, invoice.currency)}</td>
                    <td className="text-right text-success-600">{formatCurrency(invoice.totalPaid, invoice.currency)}</td>
                    <td className="text-right font-medium text-navy-900">{formatCurrency(invoice.outstanding, invoice.currency)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <Link to={`/invoices/${invoice.id}`} className="btn-ghost btn-sm p-2" aria-label="View invoice">
                          <DocumentTextIcon className="w-5 h-5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="card-footer flex items-center justify-between">
            <p className="text-sm text-navy-600">
              Showing {(pagination.page - 1) * pagination.limit + 1} to {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
            </p>
            <div className="flex gap-2">
              <button onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))} disabled={pagination.page === 1} className="btn-secondary btn-sm">Previous</button>
              <button onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))} disabled={pagination.page === pagination.totalPages} className="btn-secondary btn-sm">Next</button>
            </div>
          </div>
        )}
      </div>

      {/* Create Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Invoice" size="xl">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="clientId" className="label">Client *</label>
              <select id="clientId" {...register('clientId', { required: 'Client is required' })} className="input">
                <option value="">Select client</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name} {c.company && `(${c.company})`}</option>)}
              </select>
              {errors.clientId && <p className="mt-1 text-sm text-danger-600">{errors.clientId.message}</p>}
            </div>
            <div>
              <label htmlFor="invoiceNumber" className="label">Invoice Number</label>
              <input id="invoiceNumber" {...register('invoiceNumber')} className="input" placeholder="Auto-generated if empty" />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4">
            <div>
              <label htmlFor="issueDate" className="label">Issue Date *</label>
              <input id="issueDate" type="date" {...register('issueDate', { required: 'Issue date is required' })} className="input" />
            </div>
            <div>
              <label htmlFor="dueDate" className="label">Due Date *</label>
              <input id="dueDate" type="date" {...register('dueDate', { required: 'Due date is required' })} className="input" />
            </div>
            <div>
              <label htmlFor="paymentTerms" className="label">Payment Terms (days)</label>
              <input id="paymentTerms" type="number" {...register('paymentTerms', { valueAsNumber: true })} className="input" min="0" max="365" />
            </div>
            <div>
              <label htmlFor="currency" className="label">Currency</label>
              <select id="currency" {...register('currency')} className="input">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="CAD">CAD</option>
                <option value="AUD">AUD</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="status" className="label">Status</label>
            <select id="status" {...register('status')} className="input">
              <option value="DRAFT">Draft</option>
              <option value="SENT">Sent</option>
            </select>
          </div>

          <div>
            <label className="label flex items-center justify-between">
              Line Items
              <button type="button" onClick={addItem} className="btn-ghost btn-sm">
                <PlusIcon className="w-4 h-4" />
                Add Item
              </button>
            </label>
            <div className="space-y-3">
              {items.map((item, index) => (
                <div key={index} className="grid grid-cols-12 gap-3 items-end">
                  <div className="col-span-5">
                    <label className="sr-only">Description</label>
                    <input
                      value={item.description}
                      onChange={e => updateItem(index, 'description', e.target.value)}
                      className="input"
                      placeholder="Item description"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="sr-only">Quantity</label>
                    <input
                      type="number"
                      value={item.quantity}
                      onChange={e => updateItem(index, 'quantity', parseFloat(e.target.value) || 0)}
                      className="input"
                      min="0"
                      step="0.01"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="sr-only">Unit Price</label>
                    <input
                      type="number"
                      value={item.unitPrice}
                      onChange={e => updateItem(index, 'unitPrice', parseFloat(e.target.value) || 0)}
                      className="input"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    <span className="text-navy-900 font-medium">{formatCurrency(item.quantity * item.unitPrice, watch('currency') || 'USD')}</span>
                  </div>
                  <div className="col-span-1">
                    {items.length > 1 && (
                      <button type="button" onClick={() => removeItem(index)} className="btn-ghost p-2 text-danger-600 hover:bg-danger-50" aria-label="Remove item">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-navy-200 pt-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-navy-500">Total</p>
                <p className="text-2xl font-bold text-navy-900">{formatCurrency(calculateTotal(), watch('currency') || 'USD')}</p>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={submitting || items.length === 0 || items.some(i => !i.description || i.quantity <= 0 || i.unitPrice <= 0)} className="btn-primary">
                  {submitting ? 'Creating...' : 'Create Invoice'}
                </button>
              </div>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}