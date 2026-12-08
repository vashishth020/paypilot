import { useState, useEffect } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  ArrowLeftIcon,
  PencilIcon,
  TrashIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatCurrency, formatDate, getStatusLabel, getStatusColor } from '../../lib/utils'
import { PageLoading } from '../../components/ui/LoadingSpinner'
import { Modal } from '../../components/ui/Modal'
import { toast } from 'react-hot-toast'

interface Client {
  id: string
  name: string
  company?: string
  email: string
  phone?: string
  currency: string
  billingAddress?: any
  notes?: string
  archived: boolean
  createdAt: string
  totalInvoiced: number
  totalPaid: number
  outstandingBalance: number
  invoices: any[]
  payments: any[]
}

interface ClientForm {
  name: string
  company: string
  email: string
  phone: string
  currency: string
  billingAddress: {
    line1: string
    line2: string
    city: string
    state: string
    postalCode: string
    country: string
  }
  notes: string
}

interface ClientResponse {
  client: Client
}

export function ClientDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [client, setClient] = useState<Client | null>(null)
  const [loading, setLoading] = useState(true)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<ClientForm>()

  useEffect(() => {
    fetchClient()
  }, [id])

  const fetchClient = async () => {
    try {
      setLoading(true)
      const response = await api.get<ClientResponse>(`/clients/${id}`)
      setClient(response.client)
    } catch {
      toast.error('Failed to load client')
      navigate('/clients')
    } finally {
      setLoading(false)
    }
  }

  const openEditModal = () => {
    if (!client) return
    reset({
      name: client.name,
      company: client.company || '',
      email: client.email,
      phone: client.phone || '',
      currency: client.currency,
      billingAddress: client.billingAddress || { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' },
      notes: client.notes || '',
    })
    setEditModalOpen(true)
  }

  const onSubmit = async (data: ClientForm) => {
    setSubmitting(true)
    try {
      await api.patch(`/clients/${id}`, data)
      toast.success('Client updated')
      setEditModalOpen(false)
      fetchClient()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update client')
    } finally {
      setSubmitting(false)
    }
  }

  const handleArchive = async () => {
    if (!client) return
    if (client.archived) {
      await api.patch(`/clients/${id}/restore`, {})
      toast.success('Client restored')
    } else {
      await api.patch(`/clients/${id}/archive`, {})
      toast.success('Client archived')
    }
    fetchClient()
  }

  const handleDelete = async () => {
    if (!confirm(`Delete ${client?.name}? This cannot be undone.`)) return
    try {
      await api.delete(`/clients/${id}`)
      toast.success('Client deleted')
      navigate('/clients')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete client')
    }
  }

  if (loading) return <PageLoading />
  if (!client) return null

  const statusColor = getStatusColor(client.archived ? 'CANCELLED' : 'PAID')

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/clients" className="btn-ghost p-2" aria-label="Back to clients">
            <ArrowLeftIcon className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-navy-900">{client.name}</h1>
            <div className="flex items-center gap-3 mt-1">
              {client.company && <span className="text-navy-600">{client.company}</span>}
              <span className={`badge ${statusColor === 'success' ? 'badge-success' : 'badge-gray'}`}>
                {client.archived ? 'Archived' : 'Active'}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigate(`/invoices/new?clientId=${client.id}`)} className="btn-primary">
            <DocumentTextIcon className="w-5 h-5" />
            New Invoice
          </button>
          <button onClick={openEditModal} className="btn-secondary">
            <PencilIcon className="w-5 h-5" />
            Edit
          </button>
          <button onClick={handleArchive} className={`btn-secondary ${client.archived ? 'text-success-600' : 'text-warning-600'}`}>
            {client.archived ? (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                </svg>
                Restore
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
                Archive
              </>
            )}
          </button>
          <button onClick={handleDelete} className="btn-secondary text-danger-600">
            <TrashIcon className="w-5 h-5" />
            Delete
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="stat-card">
          <p className="stat-label">Total Invoiced</p>
          <p className="stat-value">{formatCurrency(client.totalInvoiced, client.currency)}</p>
          <DocumentTextIcon className="w-12 h-12 text-navy-200 mt-4" />
        </div>
        <div className="stat-card">
          <p className="stat-label">Total Paid</p>
          <p className="stat-value text-success-600">{formatCurrency(client.totalPaid, client.currency)}</p>
          <svg className="w-12 h-12 text-success-200 mt-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <div className="stat-card">
          <p className="stat-label">Outstanding Balance</p>
          <p className="stat-value text-warning-600">{formatCurrency(client.outstandingBalance, client.currency)}</p>
          <svg className="w-12 h-12 text-warning-200 mt-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
      </div>

      {/* Details & Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Client Details */}
        <div className="lg:col-span-1 space-y-6">
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-navy-900">Contact Information</h3>
            </div>
            <div className="card-body space-y-4">
              <div>
                <p className="text-sm text-navy-500">Email</p>
                <p className="text-navy-900"><a href={`mailto:${client.email}`} className="text-blue-600 hover:underline">{client.email}</a></p>
              </div>
              {client.phone && (
                <div>
                  <p className="text-sm text-navy-500">Phone</p>
                  <p className="text-navy-900"><a href={`tel:${client.phone}`} className="text-blue-600 hover:underline">{client.phone}</a></p>
                </div>
              )}
              <div>
                <p className="text-sm text-navy-500">Currency</p>
                <p className="text-navy-900 badge badge-info">{client.currency}</p>
              </div>
              {client.billingAddress && (
                <div>
                  <p className="text-sm text-navy-500">Billing Address</p>
                  <address className="not-italic text-navy-900">
                    {client.billingAddress.line1}<br />
                    {client.billingAddress.line2 && `${client.billingAddress.line2}<br />`}
                    {client.billingAddress.city}, {client.billingAddress.state} {client.billingAddress.postalCode}<br />
                    {client.billingAddress.country}
                  </address>
                </div>
              )}
            </div>
          </div>

          {client.notes && (
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-navy-900">Notes</h3>
              </div>
              <div className="card-body">
                <p className="text-navy-700 whitespace-pre-wrap">{client.notes}</p>
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-navy-900">Payment Behavior</h3>
            </div>
            <div className="card-body space-y-3">
              <div>
                <p className="text-sm text-navy-500">Invoices</p>
                <p className="text-2xl font-bold text-navy-900">{client.invoices.length}</p>
              </div>
              <div>
                <p className="text-sm text-navy-500">Paid On Time</p>
                <p className="text-2xl font-bold text-success-600">
                  {client.invoices.filter(i => i.status === 'PAID').length} / {client.invoices.filter(i => i.status !== 'DRAFT' && i.status !== 'CANCELLED').length}
                </p>
              </div>
              <div>
                <p className="text-sm text-navy-500">Avg Payment Delay</p>
                <p className="text-2xl font-bold text-navy-900">Calculating...</p>
              </div>
            </div>
          </div>
        </div>

        {/* Invoices */}
        <div className="lg:col-span-2">
          <div className="card">
            <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h3 className="font-semibold text-navy-900">Invoices ({client.invoices.length})</h3>
              <Link to={`/invoices?clientId=${client.id}`} className="text-sm text-blue-600 hover:text-blue-700">
                View all
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Status</th>
                    <th>Issue Date</th>
                    <th>Due Date</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Paid</th>
                    <th className="text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {client.invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-navy-500">
                        No invoices for this client yet
                      </td>
                    </tr>
                  ) : (
                    client.invoices.map((invoice) => (
                      <tr key={invoice.id}>
                        <td>
                          <Link to={`/invoices/${invoice.id}`} className="font-medium text-navy-900 hover:text-blue-600">
                            {invoice.invoiceNumber}
                          </Link>
                        </td>
                        <td>
                          <span className={`badge badge-${getStatusColor(invoice.status)}`}>
                            {getStatusLabel(invoice.status)}
                          </span>
                        </td>
                        <td>{formatDate(invoice.issueDate)}</td>
                        <td>{formatDate(invoice.dueDate)}</td>
                        <td className="text-right">{formatCurrency(invoice.amount, invoice.currency)}</td>
                        <td className="text-right text-success-600">
                          {formatCurrency(invoice.totalPaid || 0, invoice.currency)}
                        </td>
                        <td className="text-right font-medium text-navy-900">
                          {formatCurrency(invoice.outstanding || 0, invoice.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Payments */}
          {client.payments.length > 0 && (
            <div className="card mt-6">
              <div className="card-header">
                <h3 className="font-semibold text-navy-900">Recent Payments</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Invoice</th>
                      <th className="text-right">Amount</th>
                      <th>Method</th>
                    </tr>
                  </thead>
                  <tbody>
                    {client.payments.slice(0, 10).map((payment) => (
                      <tr key={payment.id}>
                        <td>{formatDate(payment.receivedAt)}</td>
                        <td>{payment.invoice?.invoiceNumber || 'N/A'}</td>
                        <td className="text-right text-success-600 font-medium">
                          {formatCurrency(payment.amount, payment.currency)}
                        </td>
                        <td><span className="badge badge-gray">{payment.method}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit Modal */}
      <Modal open={editModalOpen} onClose={() => setEditModalOpen(false)} title="Edit Client" size="lg">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="name" className="label">Name *</label>
              <input id="name" {...register('name', { required: 'Name is required' })} className="input" />
              {errors.name && <p className="mt-1 text-sm text-danger-600">{errors.name.message}</p>}
            </div>
            <div>
              <label htmlFor="company" className="label">Company</label>
              <input id="company" {...register('company')} className="input" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="email" className="label">Email *</label>
              <input id="email" type="email" {...register('email', { required: 'Email is required', pattern: { value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i, message: 'Invalid email' } })} className="input" />
              {errors.email && <p className="mt-1 text-sm text-danger-600">{errors.email.message}</p>}
            </div>
            <div>
              <label htmlFor="phone" className="label">Phone</label>
              <input id="phone" {...register('phone')} className="input" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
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
            <label className="label">Billing Address</label>
            <div className="grid grid-cols-2 gap-4">
              <input {...register('billingAddress.line1')} className="input" placeholder="Address line 1" />
              <input {...register('billingAddress.line2')} className="input" placeholder="Address line 2" />
              <input {...register('billingAddress.city')} className="input" placeholder="City" />
              <input {...register('billingAddress.state')} className="input" placeholder="State" />
              <input {...register('billingAddress.postalCode')} className="input" placeholder="Postal Code" />
              <select {...register('billingAddress.country')} className="input">
                <option value="US">United States</option>
                <option value="CA">Canada</option>
                <option value="GB">United Kingdom</option>
                <option value="AU">Australia</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="notes" className="label">Notes</label>
            <textarea id="notes" {...register('notes')} className="input" rows={3} />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button type="button" onClick={() => setEditModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}