// API base URL - uses Vercel functions in production, local in development
const API_BASE = (import.meta as any).env?.VITE_API_URL || '/api'

class ApiClient {
  private getToken: () => Promise<string | null>

  constructor(getToken: () => Promise<string | null>) {
    this.getToken = getToken
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = await this.getToken()

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    }

    if (token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    })

    if (response.status === 401) {
      // Token expired, Clerk will handle refresh
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }))
      throw new Error(error.message || `HTTP ${response.status}`)
    }

    if (response.status === 204) {
      return {} as T
    }

    return response.json()
  }

  // Legacy methods for backward compatibility
  async get<T>(endpoint: string, params?: Record<string, any>): Promise<T> {
    const query = params ? '?' + new URLSearchParams(params).toString() : ''
    return this.request<T>(`${endpoint}${query}`, { method: 'GET' })
  }

  async post<T>(endpoint: string, data: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async patch<T>(endpoint: string, data: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'DELETE' })
  }

  // Organizations
  getOrganization = () => this.get<{ organization: any }>('/organization')
  updateOrganization = (data: Partial<any>) =>
    this.patch<{ organization: any }>('/organization', data)

  // Clients
  getClients = (params?: {
    page?: number
    limit?: number
    search?: string
    archived?: boolean
    sortBy?: string
    sortOrder?: 'asc' | 'desc'
  }) => {
    const query = new URLSearchParams()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) query.append(key, String(value))
      })
    }
    return this.get<{ clients: any[]; pagination: any }>(`/clients?${query}`)
  }

  getClient = (id: string) => this.get<{ client: any }>(`/clients/${id}`)
  createClient = (data: any) =>
    this.post<{ client: any }>('/clients', data)
  updateClient = (id: string, data: any) =>
    this.patch<{ client: any }>(`/clients/${id}`, data)
  deleteClient = (id: string) =>
    this.delete<void>(`/clients/${id}`)
  archiveClient = (id: string) =>
    this.post<{ client: any }>(`/clients/${id}/archive`, {})
  restoreClient = (id: string) =>
    this.post<{ client: any }>(`/clients/${id}/restore`, {})

  // Invoices
  getInvoices = (params?: {
    page?: number
    limit?: number
    status?: string
    clientId?: string
    search?: string
    sortBy?: string
    sortOrder?: 'asc' | 'desc'
  }) => {
    const query = new URLSearchParams()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) query.append(key, String(value))
      })
    }
    return this.get<{ invoices: any[]; pagination: any }>(`/invoices?${query}`)
  }

  getInvoice = (id: string) => this.get<{ invoice: any }>(`/invoices/${id}`)
  createInvoice = (data: any) =>
    this.post<{ invoice: any }>('/invoices', data)
  updateInvoice = (id: string, data: any) =>
    this.patch<{ invoice: any }>(`/invoices/${id}`, data)
  deleteInvoice = (id: string) =>
    this.delete<void>(`/invoices/${id}`)
  sendInvoice = (id: string) =>
    this.post<{ invoice: any }>(`/invoices/${id}/send`, {})
  cancelInvoice = (id: string) =>
    this.post<{ invoice: any }>(`/invoices/${id}/cancel`, {})
  recordPayment = (id: string, data: any) =>
    this.post<{ payment: any; invoice: any }>(`/invoices/${id}/payments`, data)
  createStripeCheckout = (id: string) =>
    this.post<{ url: string }>(`/invoices/${id}/checkout`, {})

  // Payments
  getPayments = (params?: {
    page?: number
    limit?: number
    clientId?: string
    invoiceId?: string
    method?: string
    startDate?: string
    endDate?: string
  }) => {
    const query = new URLSearchParams()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) query.append(key, String(value))
      })
    }
    return this.get<{ payments: any[]; pagination: any }>(`/payments?${query}`)
  }

  createPayment = (data: any) =>
    this.post<{ payment: any }>('/payments', data)
  createStripePaymentCheckout = (data: { invoiceId: string; clientId: string }) =>
    this.post<{ url: string }>('/payments/checkout', data)

  // Reminders
  getReminderRules = () => this.get<{ rules: any[] }>('/reminders/rules')
  createReminderRule = (data: any) =>
    this.post<{ rule: any }>('/reminders/rules', data)
  updateReminderRule = (id: string, data: any) =>
    this.patch<{ rule: any }>(`/reminders/rules/${id}`, data)
  deleteReminderRule = (id: string) =>
    this.delete<void>(`/reminders/rules/${id}`)
  toggleReminderRule = (id: string) =>
    this.post<{ rule: any }>(`/reminders/rules/${id}/toggle`, {})

  getReminderJobs = (params?: { limit?: number; status?: string }) => {
    const query = new URLSearchParams()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) query.append(key, String(value))
      })
    }
    return this.get<{ jobs: any[] }>(`/reminders/jobs?${query}`)
  }
  triggerReminder = (invoiceId: string, ruleId: string) =>
    this.post<{ job: any }>('/reminders/trigger', { invoiceId, ruleId })
  cancelReminderJob = (id: string) =>
    this.delete<void>(`/reminders/jobs/${id}`)

  // AI
  generateReminder = (data: { invoiceId: string; tone?: string; customInstructions?: string }) =>
    this.post<{ message: string; aiMessageId: string }>('/ai/generate-reminder', data)
  classifyResponse = (clientMessage: string) =>
    this.post<{ classification: string; aiMessageId: string }>('/ai/classify-response', { clientMessage })
  generateReply = (data: { clientMessage: string; classification: string; tone?: string; invoiceId?: string }) =>
    this.post<{ message: string; aiMessageId: string }>('/ai/generate-reply', data)
  getAiMessages = (params?: { limit?: number; type?: string }) => {
    const query = new URLSearchParams()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) query.append(key, String(value))
      })
    }
    return this.get<{ messages: any[] }>(`/ai/messages?${query}`)
  }
  updateAiMessage = (id: string, data: { editedText?: string; status?: string }) =>
    this.patch<{ message: any }>(`/ai/messages/${id}`, data)

  // Dashboard
  getDashboardOverview = () => this.get<{ stats: any }>('/dashboard/overview')
  getMonthlyCollections = (months?: number) =>
    this.get<{ data: any[] }>(`/dashboard/monthly-collections?months=${months || 12}`)
  getStatusBreakdown = () => this.get<{ data: any[] }>('/dashboard/status-breakdown')
  getAgingReport = () => this.get<{ data: any[] }>('/dashboard/aging-report')
  getClientPaymentHistory = (clientId: string) =>
    this.get<{ data: any[] }>(`/dashboard/client-payment-history/${clientId}`)

  // Subscription
  getSubscription = () => this.get<{ subscription: any }>('/subscription')
  getUsage = () => this.get<{ usage: any }>('/subscription/usage')
  getLimits = () => this.get<{ limits: any }>('/subscription/limits')
  getBillingHistory = (params?: { limit?: number }) => {
    const query = new URLSearchParams()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) query.append(key, String(value))
      })
    }
    return this.get<{ history: any[] }>(`/subscription/history?${query}`)
  }
  createCheckoutSession = (data: { tier: string; successUrl: string; cancelUrl: string }) =>
    this.post<{ url: string }>('/subscription/checkout', data)
  createPortalSession = () =>
    this.post<{ url: string }>('/subscription/portal', {})
  cancelSubscription = () =>
    this.post<{ subscription: any }>('/subscription/cancel', {})
  reactivateSubscription = () =>
    this.post<{ subscription: any }>('/subscription/reactivate', {})

  // Settings
  getNotificationPreferences = () =>
    this.get<{ preferences: any }>('/settings/notifications')
  updateNotificationPreferences = (data: any) =>
    this.patch<{ preferences: any }>('/settings/notifications', data)
  changePassword = (data: { currentPassword: string; newPassword: string }) =>
    this.post<void>('/settings/change-password', data)
  testEmail = (email: string) =>
    this.post<void>('/settings/integrations/email/test', { email })

  // Demo
  createDemo = () =>
    this.post<{ email: string; password: string; organizationId: string }>('/demo/create', {})
}

// Singleton instance
let apiInstance: ApiClient | null = null

export const initializeApi = (getToken: () => Promise<string | null>) => {
  apiInstance = new ApiClient(getToken)
  return apiInstance
}

export const api = {
  // Legacy methods
  get: <T>(endpoint: string, params?: Record<string, any>) => apiInstance?.get<T>(endpoint, params)!,
  post: <T>(endpoint: string, data: any) => apiInstance?.post<T>(endpoint, data)!,
  patch: <T>(endpoint: string, data: any) => apiInstance?.patch<T>(endpoint, data)!,
  delete: <T>(endpoint: string) => apiInstance?.delete<T>(endpoint)!,

  // Organizations
  getOrganization: () => apiInstance?.getOrganization()!,
  updateOrganization: (data: any) => apiInstance?.updateOrganization(data)!,
  // Clients
  getClients: (params?: any) => apiInstance?.getClients(params)!,
  getClient: (id: string) => apiInstance?.getClient(id)!,
  createClient: (data: any) => apiInstance?.createClient(data)!,
  updateClient: (id: string, data: any) => apiInstance?.updateClient(id, data)!,
  deleteClient: (id: string) => apiInstance?.deleteClient(id)!,
  archiveClient: (id: string) => apiInstance?.archiveClient(id)!,
  restoreClient: (id: string) => apiInstance?.restoreClient(id)!,
  // Invoices
  getInvoices: (params?: any) => apiInstance?.getInvoices(params)!,
  getInvoice: (id: string) => apiInstance?.getInvoice(id)!,
  createInvoice: (data: any) => apiInstance?.createInvoice(data)!,
  updateInvoice: (id: string, data: any) => apiInstance?.updateInvoice(id, data)!,
  deleteInvoice: (id: string) => apiInstance?.deleteInvoice(id)!,
  sendInvoice: (id: string) => apiInstance?.sendInvoice(id)!,
  cancelInvoice: (id: string) => apiInstance?.cancelInvoice(id)!,
  recordPayment: (id: string, data: any) => apiInstance?.recordPayment(id, data)!,
  createStripeCheckout: (id: string) => apiInstance?.createStripeCheckout(id)!,
  // Payments
  getPayments: (params?: any) => apiInstance?.getPayments(params)!,
  createPayment: (data: any) => apiInstance?.createPayment(data)!,
  createStripePaymentCheckout: (data: any) => apiInstance?.createStripePaymentCheckout(data)!,
  // Reminders
  getReminderRules: () => apiInstance?.getReminderRules()!,
  createReminderRule: (data: any) => apiInstance?.createReminderRule(data)!,
  updateReminderRule: (id: string, data: any) => apiInstance?.updateReminderRule(id, data)!,
  deleteReminderRule: (id: string) => apiInstance?.deleteReminderRule(id)!,
  toggleReminderRule: (id: string) => apiInstance?.toggleReminderRule(id)!,
  getReminderJobs: (params?: any) => apiInstance?.getReminderJobs(params)!,
  triggerReminder: (invoiceId: string, ruleId: string) => apiInstance?.triggerReminder(invoiceId, ruleId)!,
  cancelReminderJob: (id: string) => apiInstance?.cancelReminderJob(id)!,
  // AI
  generateReminder: (data: any) => apiInstance?.generateReminder(data)!,
  classifyResponse: (message: string) => apiInstance?.classifyResponse(message)!,
  generateReply: (data: any) => apiInstance?.generateReply(data)!,
  getAiMessages: (params?: any) => apiInstance?.getAiMessages(params)!,
  updateAiMessage: (id: string, data: any) => apiInstance?.updateAiMessage(id, data)!,
  // Dashboard
  getDashboardOverview: () => apiInstance?.getDashboardOverview()!,
  getMonthlyCollections: (months?: number) => apiInstance?.getMonthlyCollections(months)!,
  getStatusBreakdown: () => apiInstance?.getStatusBreakdown()!,
  getAgingReport: () => apiInstance?.getAgingReport()!,
  getClientPaymentHistory: (clientId: string) => apiInstance?.getClientPaymentHistory(clientId)!,
  // Subscription
  getSubscription: () => apiInstance?.getSubscription()!,
  getUsage: () => apiInstance?.getUsage()!,
  getLimits: () => apiInstance?.getLimits()!,
  getBillingHistory: (params?: any) => apiInstance?.getBillingHistory(params)!,
  createCheckoutSession: (data: any) => apiInstance?.createCheckoutSession(data)!,
  createPortalSession: () => apiInstance?.createPortalSession()!,
  cancelSubscription: () => apiInstance?.cancelSubscription()!,
  reactivateSubscription: () => apiInstance?.reactivateSubscription()!,
  // Settings
  getNotificationPreferences: () => apiInstance?.getNotificationPreferences()!,
  updateNotificationPreferences: (data: any) => apiInstance?.updateNotificationPreferences(data)!,
  changePassword: (data: any) => apiInstance?.changePassword(data)!,
  testEmail: (email: string) => apiInstance?.testEmail(email)!,
  // Demo
  createDemo: () => apiInstance?.createDemo()!,
}