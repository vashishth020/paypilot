import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.VITE_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

async function getOrgId(req: VercelRequest): Promise<string | null> {
  const authHeader = req.headers.authorization
  if (!authHeader) return null

  const token = authHeader.replace('Bearer ', '')
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) return null

  const orgId = req.body.organizationId || req.query.orgId
  if (!orgId) return null

  const { data: membership } = await supabase
    .from('memberships')
    .select('role')
    .eq('organization_id', orgId)
    .eq('user_id', user.id)
    .single()

  if (!membership) return null

  return orgId
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const orgId = await getOrgId(req)
  if (!orgId) return res.status(401).json({ error: 'Unauthorized' })

  const path = req.url?.split('?')[0] || ''

  try {
    // GET /dashboard/overview
    if (path.endsWith('/dashboard/overview') && req.method === 'GET') {
      const [
        { data: invoices },
        { data: payments },
        { data: clients },
        { data: overdueInvoices },
      ] = await Promise.all([
        supabase.from('invoices').select('amount, outstanding, status').eq('organization_id', orgId),
        supabase.from('payments').select('amount, received_at').eq('organization_id', orgId).eq('status', 'COMPLETED'),
        supabase.from('clients').select('id').eq('organization_id', orgId).eq('archived', false),
        supabase.from('invoices').select('outstanding').eq('organization_id', orgId).eq('is_overdue', true),
      ])

      const totalInvoiced = invoices?.reduce((sum, i) => sum + (i.amount || 0), 0) || 0
      const totalOutstanding = invoices?.reduce((sum, i) => sum + (i.outstanding || 0), 0) || 0
      const totalCollected = payments?.reduce((sum, p) => sum + (p.amount || 0), 0) || 0
      const totalClients = clients?.length || 0
      const overdueAmount = overdueInvoices?.reduce((sum, i) => sum + (i.outstanding || 0), 0) || 0
      const overdueCount = overdueInvoices?.length || 0

      return res.json({
        stats: {
          totalInvoiced,
          totalOutstanding,
          totalCollected,
          totalClients,
          overdueAmount,
          overdueCount,
        }
      })
    }

    // GET /dashboard/monthly-collections
    if (path.endsWith('/dashboard/monthly-collections') && req.method === 'GET') {
      const months = parseInt(req.query.months as string) || 12
      const startDate = new Date()
      startDate.setMonth(startDate.getMonth() - months + 1)
      startDate.setDate(1)

      const { data: payments } = await supabase
        .from('payments')
        .select('amount, received_at')
        .eq('organization_id', orgId)
        .eq('status', 'COMPLETED')
        .gte('received_at', startDate.toISOString())
        .order('received_at', { ascending: true })

      // Group by month
      const monthlyData: Record<string, number> = {}
      payments?.forEach(p => {
        const month = new Date(p.received_at).toISOString().slice(0, 7) // YYYY-MM
        monthlyData[month] = (monthlyData[month] || 0) + p.amount
      })

      const data = Object.entries(monthlyData).map(([month, amount]) => ({
        month,
        amount,
      }))

      return res.json({ data })
    }

    // GET /dashboard/status-breakdown
    if (path.endsWith('/dashboard/status-breakdown') && req.method === 'GET') {
      const { data: invoices } = await supabase
        .from('invoices')
        .select('status, amount, outstanding')
        .eq('organization_id', orgId)

      const breakdown: Record<string, { count: number; amount: number; outstanding: number }> = {}
      invoices?.forEach(i => {
        if (!breakdown[i.status]) breakdown[i.status] = { count: 0, amount: 0, outstanding: 0 }
        breakdown[i.status].count++
        breakdown[i.status].amount += i.amount
        breakdown[i.status].outstanding += i.outstanding
      })

      const data = Object.entries(breakdown).map(([status, values]) => ({
        status,
        ...values,
      }))

      return res.json({ data })
    }

    // GET /dashboard/aging-report
    if (path.endsWith('/dashboard/aging-report') && req.method === 'GET') {
      const { data: invoices } = await supabase
        .from('invoices')
        .select('id, invoice_number, client:clients(name), amount, outstanding, due_date, issue_date')
        .eq('organization_id', orgId)
        .in('status', ['SENT', 'PENDING', 'OVERDUE', 'PARTIALLY_PAID'])

      const now = new Date()
      const aging = {
        current: [] as any[],
        '1-30': [] as any[],
        '31-60': [] as any[],
        '61-90': [] as any[],
        '90+': [] as any[],
      }

      invoices?.forEach(inv => {
        const due = new Date(inv.due_date)
        const diffDays = Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24))

        const item = {
          id: inv.id,
          invoice_number: inv.invoice_number,
          client: inv.client?.name || 'Unknown',
          amount: inv.amount,
          outstanding: inv.outstanding,
          due_date: inv.due_date,
          days_overdue: Math.max(0, diffDays),
        }

        if (diffDays <= 0) aging.current.push(item)
        else if (diffDays <= 30) aging['1-30'].push(item)
        else if (diffDays <= 60) aging['31-60'].push(item)
        else if (diffDays <= 90) aging['61-90'].push(item)
        else aging['90+'].push(item)
      })

      return res.json({ data: aging })
    }

    // GET /dashboard/client-payment-history/:clientId
    if (path.match(/\/dashboard\/client-payment-history\/([^\/]+)$/) && req.method === 'GET') {
      const clientId = path.split('/').pop()
      const { data: payments } = await supabase
        .from('payments')
        .select('*, invoice:invoices(invoice_number)')
        .eq('organization_id', orgId)
        .eq('client_id', clientId)
        .order('received_at', { ascending: false })

      const data = payments?.map(p => ({
        id: p.id,
        amount: p.amount,
        currency: p.currency,
        method: p.method,
        status: p.status,
        reference: p.reference,
        invoice_number: p.invoice?.invoice_number,
        received_at: p.received_at,
      })) || []

      return res.json({ data })
    }

    return res.status(404).json({ error: 'Not found' })
  } catch (error) {
    console.error('Dashboard API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}