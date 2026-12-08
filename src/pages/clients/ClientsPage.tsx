import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  PlusIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatCurrency } from '../../lib/utils'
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
  archived: boolean
  createdAt: string
  outstandingBalance: number
  totalInvoiced: number
  invoiceCount: number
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

interface ClientsResponse {
  clients: Client[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 })
  const [filters, setFilters] = useState({
    search: '',
    archived: false,
    sortBy: 'name' as const,
    sortOrder: 'asc' as const,
  })
  const [modalOpen, setModalOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm<ClientForm>({
    defaultValues: {
      name: '',
      company: '',
      email: '',
      phone: '',
      currency: 'USD',
      billingAddress: { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' },
      notes: '',
    },
  })

  useEffect(() => {
    fetchClients()
  }, [pagination.page, filters])

  const fetchClients = async () => {
    try {
      setLoading(true)
      const response = await api.get<ClientsResponse>('/clients', {
        page: pagination.page,
        limit: pagination.limit,
        search: filters.search,
        archived: filters.archived,
        sortBy: filters.sortBy,
        sortOrder: filters.sortOrder,
      })
      setClients(response.clients)
      setPagination(prev => ({ ...prev, ...response.pagination }))
    } catch (error) {
      toast.error('Failed to load clients')
    } finally {
      setLoading(false)
    }
  }

  const openCreateModal = () => {
    setEditingClient(null)
    reset({
      name: '',
      company: '',
      email: '',
      phone: '',
      currency: 'USD',
      billingAddress: { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' },
      notes: '',
    })
    setModalOpen(true)
  }

  const openEditModal = (client: Client) => {
    setEditingClient(client)
    setValue('name', client.name)
    setValue('company', client.company || '')
    setValue('email', client.email)
    setValue('phone', client.phone || '')
    setValue('currency', client.currency)
    setModalOpen(true)
  }

  const onSubmit = async (data: ClientForm) => {
    setSubmitting(true)
    try {
      if (editingClient) {
        await api.patch(`/clients/${editingClient.id}`, data)
        toast.success('Client updated')
      } else {
        await api.post('/clients', data)
        toast.success('Client created')
      }
      setModalOpen(false)
      fetchClients()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save client')
    } finally {
      setSubmitting(false)
    }
  }

  const handleArchive = async (client: Client) => {
    if (client.archived) {
      await api.patch(`/clients/${client.id}/restore`, {})
      toast.success('Client restored')
    } else {
      await api.patch(`/clients/${client.id}/archive`, {})
      toast.success('Client archived')
    }
    fetchClients()
  }

  const handleDelete = async (client: Client) => {
    if (!confirm(`Delete ${client.name}? This cannot be undone.`)) return
    try {
      await api.delete(`/clients/${client.id}`)
      toast.success('Client deleted')
      fetchClients()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete client')
    }
  }

  if (loading) return <PageLoading />

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Clients</h1>
          <p className="text-navy-600 mt-1">Manage your client directory</p>
        </div>
        <button onClick={openCreateModal} className="btn-primary">
          <PlusIcon className="w-5 h-5" />
          Add Client
        </button>
      </div>

      {/* Search & Filters */}
      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-navy-400" />
            <input
              type="search"
              placeholder="Search clients..."
              value={filters.search}
              onChange={e => setFilters(prev => ({ ...prev, search: e.target.value, page: 1 }))}
              className="input pl-12"
              aria-label="Search clients"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-navy-700">
              <input
                type="checkbox"
                checked={filters.archived}
                onChange={e => setFilters(prev => ({ ...prev, archived: e.target.checked, page: 1 }))}
                className="h-4 w-4 text-blue-600 border-navy-300 rounded focus:ring-blue-500"
              />
              Show archived
            </label>

            <select
              value={`${filters.sortBy},${filters.sortOrder}`}
              onChange={e => {
                const [sortBy, sortOrder] = e.target.value.split(',')
                setFilters(prev => ({ ...prev, sortBy: sortBy as any, sortOrder: sortOrder as any }))
              }}
              className="input py-2 text-sm"
              aria-label="Sort by"
            >
              <option value="name,asc">Name (A-Z)</option>
              <option value="name,desc">Name (Z-A)</option>
              <option value="company,asc">Company (A-Z)</option>
              <option value="company,desc">Company (Z-A)</option>
              <option value="email,asc">Email (A-Z)</option>
              <option value="createdAt,desc">Newest first</option>
              <option value="createdAt,asc">Oldest first</option>
              <option value="outstandingBalance,desc">Highest balance</option>
            </select>
          </div>
        </div>
      </div>

      {/* Clients Table */}
      <div className="card">
        <div className="overflow-x-auto">
          <table className="table" role="grid">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Contact</th>
                <th scope="col">Currency</th>
                <th scope="col" className="text-right">Outstanding</th>
                <th scope="col" className="text-right">Total Invoiced</th>
                <th scope="col">Invoices</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {clients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-navy-500">
                    {filters.search ? 'No clients match your search' : 'No clients yet. Add your first client to get started.'}
                  </td>
                </tr>
              ) : (
                clients.map((client) => (
                  <tr key={client.id}>
                    <td>
                      <Link to={`/clients/${client.id}`} className="font-medium text-navy-900 hover:text-blue-600">
                        {client.name}
                      </Link>
                      {client.company && (
                        <p className="text-sm text-navy-500">{client.company}</p>
                      )}
                    </td>
                    <td>
                      <p className="text-navy-900">{client.email}</p>
                      {client.phone && <p className="text-sm text-navy-500">{client.phone}</p>}
                    </td>
                    <td>
                      <span className="badge badge-info">{client.currency}</span>
                    </td>
                    <td className="text-right font-medium text-navy-900">
                      {formatCurrency(client.outstandingBalance, client.currency)}
                    </td>
                    <td className="text-right text-navy-600">
                      {formatCurrency(client.totalInvoiced, client.currency)}
                    </td>
                    <td className="text-navy-600">{client.invoiceCount}</td>
                    <td>
                      <span className={client.archived ? 'badge badge-gray' : 'badge badge-success'}>
                        {client.archived ? 'Archived' : 'Active'}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/clients/${client.id}`}
                          className="btn-ghost btn-sm p-2"
                          aria-label={`View ${client.name}`}
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </Link>
                        <button
                          onClick={() => openEditModal(client)}
                          className="btn-ghost btn-sm p-2"
                          aria-label={`Edit ${client.name}`}
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => handleArchive(client)}
                          className={`btn-ghost btn-sm p-2 ${client.archived ? 'text-success-600 hover:bg-success-50' : 'text-warning-600 hover:bg-warning-50'}`}
                          aria-label={client.archived ? `Restore ${client.name}` : `Archive ${client.name}`}
                        >
                          {client.archived ? (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                            </svg>
                          ) : (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                            </svg>
                          )}
                        </button>
                        {!client.archived && (
                          <button
                            onClick={() => handleDelete(client)}
                            className="btn-ghost btn-sm p-2 text-danger-600 hover:bg-danger-50"
                            aria-label={`Delete ${client.name}`}
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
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
              <button
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))}
                disabled={pagination.page === 1}
                className="btn-secondary btn-sm"
              >
                Previous
              </button>
              <button
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))}
                disabled={pagination.page === pagination.totalPages}
                className="btn-secondary btn-sm"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingClient ? 'Edit Client' : 'Add Client'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="name" className="label">Name *</label>
              <input id="name" {...register('name', { required: 'Name is required' })} className="input" />
              {errors.name && <p className="mt-1 text-sm text-danger-600">{errors.name.message}</p>}
            </div>
            <div>
              <label htmlFor="company" className="label">Company</label>
              <input id="company" {...register('company')} className="input" placeholder="Company name" />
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
              <input id="phone" {...register('phone')} className="input" placeholder="+1 (555) 000-0000" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="currency" className="label">Currency</label>
              <select id="currency" {...register('currency')} className="input">
                <option value="USD">USD - US Dollar</option>
                <option value="EUR">EUR - Euro</option>
                <option value="GBP">GBP - British Pound</option>
                <option value="CAD">CAD - Canadian Dollar</option>
                <option value="AUD">AUD - Australian Dollar</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Billing Address</label>
            <div className="grid grid-cols-2 gap-4">
              <input {...register('billingAddress.line1')} className="input" placeholder="Address line 1" />
              <input {...register('billingAddress.line2')} className="input" placeholder="Address line 2" />
              <input {...register('billingAddress.city')} className="input" placeholder="City" />
              <input {...register('billingAddress.state')} className="input" placeholder="State/Province" />
              <input {...register('billingAddress.postalCode')} className="input" placeholder="Postal Code" />
              <select {...register('billingAddress.country')} className="input">
                <option value="US">United States</option>
                <option value="CA">Canada</option>
                <option value="GB">United Kingdom</option>
                <option value="AU">Australia</option>
                <option value="DE">Germany</option>
                <option value="FR">France</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="notes" className="label">Notes</label>
            <textarea id="notes" {...register('notes')} className="input" rows={3} placeholder="Internal notes about this client" />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Saving...' : (editingClient ? 'Save Changes' : 'Create Client')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}