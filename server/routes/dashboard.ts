import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler } from '../middleware/errorHandler.js'
import { AuthRequest } from '../middleware/auth.js'
import { startOfMonth, endOfMonth, subMonths, format, eachMonthOfInterval } from 'date-fns'

const router = Router()

const querySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
})

// Get dashboard overview
router.get('/overview', asyncHandler(async (req: AuthRequest, res) => {
  const { startDate, endDate } = querySchema.parse(req.query)
  const orgId = req.organization!.id

  const dateFilter: any = {}
  if (startDate) dateFilter.gte = new Date(startDate)
  if (endDate) dateFilter.lte = new Date(endDate)

  const where = { organizationId: orgId, ...(Object.keys(dateFilter).length ? { issueDate: dateFilter } : {}) }

  // Get all invoices for calculations
  const invoices = await prisma.invoice.findMany({
    where: { organizationId: orgId },
    include: { payments: true },
  })

  // Calculate totals
  const totalInvoiced = invoices.reduce((sum, inv) => sum + Number(inv.amount), 0)
  const totalCollected = invoices.reduce((sum, inv) =>
    sum + inv.payments.reduce((pSum, p) => pSum + Number(p.amount), 0), 0)
  const outstandingBalance = totalInvoiced - totalCollected

  // Overdue invoices
  const now = new Date()
  const overdueInvoices = invoices.filter(inv =>
    inv.status !== 'PAID' && inv.status !== 'CANCELLED' && new Date(inv.dueDate) < now
  )
  const overdueCount = overdueInvoices.length
  const overdueAmount = overdueInvoices.reduce((sum, inv) => {
    const paid = inv.payments.reduce((pSum, p) => pSum + Number(p.amount), 0)
    return sum + Math.max(0, Number(inv.amount) - paid)
  }, 0)

  // Collection rate
  const sentInvoices = invoices.filter(inv => inv.status !== 'DRAFT' && inv.status !== 'CANCELLED')
  const paidInvoices = invoices.filter(inv => inv.status === 'PAID')
  const collectionRate = sentInvoices.length > 0 ? (paidInvoices.length / sentInvoices.length) * 100 : 0

  // Upcoming payments (due in next 7 days)
  const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  const upcomingPayments = invoices
    .filter(inv => inv.status !== 'PAID' && inv.status !== 'CANCELLED' && new Date(inv.dueDate) <= nextWeek && new Date(inv.dueDate) >= now)
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
    .slice(0, 10)

  // Recent activity
  const recentActivity = await prisma.activityLog.findMany({
    where: { organizationId: orgId },
    orderBy: { createdAt: 'desc' },
    take: 10,
    include: { user: { select: { firstName: true, lastName: true } } },
  })

  // Upcoming reminders
  const upcomingReminders = await prisma.reminderJob.findMany({
    where: { organizationId: orgId, status: 'PENDING', scheduledFor: { gte: now } },
    orderBy: { scheduledFor: 'asc' },
    take: 10,
    include: { invoice: { select: { invoiceNumber: true, client: { select: { name: true } } } }, rule: { select: { name: true, tone: true } } },
  })

  res.json({
    overview: {
      totalInvoiced,
      totalCollected,
      outstandingBalance,
      overdueCount,
      overdueAmount,
      collectionRate: Math.round(collectionRate * 10) / 10,
      invoiceCount: invoices.length,
      paidCount: paidInvoices.length,
      pendingCount: invoices.filter(inv => inv.status === 'SENT' || inv.status === 'PENDING').length,
    },
    upcomingPayments: upcomingPayments.map(inv => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      clientName: inv.client?.name || 'Unknown',
      amount: Number(inv.amount),
      currency: inv.currency,
      dueDate: inv.dueDate,
      daysUntilDue: Math.ceil((new Date(inv.dueDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
    })),
    recentActivity: recentActivity.map(a => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      userName: a.user ? `${a.user.firstName} ${a.user.lastName}` : 'System',
      createdAt: a.createdAt,
      metadata: a.metadata,
    })),
    upcomingReminders: upcomingReminders.map(r => ({
      id: r.id,
      invoiceNumber: r.invoice.invoiceNumber,
      clientName: r.invoice.client.name,
      ruleName: r.rule.name,
      tone: r.rule.tone,
      scheduledFor: r.scheduledFor,
    })),
  })
}))

// Get monthly collections chart data
router.get('/charts/monthly-collections', asyncHandler(async (req: AuthRequest, res) => {
  const { months = 12 } = z.object({ months: z.coerce.number().int().min(1).max(24).default(12) }).parse(req.query)
  const orgId = req.organization!.id

  const endDate = endOfMonth(new Date())
  const startDate = startOfMonth(subMonths(endDate, months - 1))

  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId: orgId,
      paidAt: { gte: startDate, lte: endDate },
      status: 'PAID',
    },
    include: { payments: true },
  })

  // Group by month
  const monthsArray = eachMonthOfInterval({ start: startDate, end: endDate })
  const data = monthsArray.map(month => {
    const monthStart = startOfMonth(month)
    const monthEnd = endOfMonth(month)

    const monthInvoices = invoices.filter(inv =>
      inv.paidAt && new Date(inv.paidAt) >= monthStart && new Date(inv.paidAt) <= monthEnd
    )

    const collected = monthInvoices.reduce((sum, inv) =>
      sum + inv.payments.reduce((pSum, p) => pSum + Number(p.amount), 0), 0)

    return {
      month: format(month, 'MMM yyyy'),
      collected,
      invoiceCount: monthInvoices.length,
    }
  })

  res.json({ data })
}))

// Get invoice status breakdown
router.get('/charts/status-breakdown', asyncHandler(async (req: AuthRequest, res) => {
  const orgId = req.organization!.id

  const invoices = await prisma.invoice.findMany({
    where: { organizationId: orgId, status: { not: 'DRAFT' } },
    select: { status: true, amount: true },
  })

  const statusCounts: Record<string, { count: number; amount: number }> = {}

  for (const inv of invoices) {
    if (!statusCounts[inv.status]) {
      statusCounts[inv.status] = { count: 0, amount: 0 }
    }
    statusCounts[inv.status].count++
    statusCounts[inv.status].amount += Number(inv.amount)
  }

  const data = Object.entries(statusCounts).map(([status, values]) => ({
    status,
    label: status.replace('_', ' '),
    count: values.count,
    amount: values.amount,
  }))

  res.json({ data })
}))

// Get aging report
router.get('/reports/aging', asyncHandler(async (req: AuthRequest, res) => {
  const orgId = req.organization!.id
  const now = new Date()

  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId: orgId,
      status: { in: ['SENT', 'PENDING', 'OVERDUE', 'PARTIALLY_PAID'] },
    },
    include: { client: true, payments: true },
  })

  const buckets = {
    current: { label: 'Current', count: 0, amount: 0, invoices: [] as any[] },
    '1-30': { label: '1-30 Days', count: 0, amount: 0, invoices: [] as any[] },
    '31-60': { label: '31-60 Days', count: 0, amount: 0, invoices: [] as any[] },
    '61-90': { label: '61-90 Days', count: 0, amount: 0, invoices: [] as any[] },
    '90+': { label: '90+ Days', count: 0, amount: 0, invoices: [] as any[] },
  }

  for (const inv of invoices) {
    const paid = inv.payments.reduce((sum, p) => sum + Number(p.amount), 0)
    const outstanding = Math.max(0, Number(inv.amount) - paid)

    if (outstanding <= 0.01) continue

    const dueDate = new Date(inv.dueDate)
    const daysOverdue = Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24))

    let bucket: keyof typeof buckets
    if (daysOverdue <= 0) bucket = 'current'
    else if (daysOverdue <= 30) bucket = '1-30'
    else if (daysOverdue <= 60) bucket = '31-60'
    else if (daysOverdue <= 90) bucket = '61-90'
    else bucket = '90+'

    buckets[bucket].count++
    buckets[bucket].amount += outstanding
    buckets[bucket].invoices.push({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      clientName: inv.client.name,
      amount: outstanding,
      currency: inv.currency,
      dueDate: inv.dueDate,
      daysOverdue: Math.max(0, daysOverdue),
    })
  }

  res.json({
    data: Object.entries(buckets).map(([key, value]) => ({
      bucket: key,
      ...value,
    })),
    totalOutstanding: Object.values(buckets).reduce((sum, b) => sum + b.amount, 0),
  })
}))

// Get client payment history
router.get('/reports/client-payment-history', asyncHandler(async (req: AuthRequest, res) => {
  const { clientId, page = 1, limit = 20 } = z.object({
    clientId: z.string().cuid().optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  }).parse(req.query)

  const orgId = req.organization!.id
  const skip = (page - 1) * limit

  const where: any = { organizationId: orgId }
  if (clientId) where.clientId = clientId

  const clients = await prisma.client.findMany({
    where,
    skip,
    take: limit,
    include: {
      invoices: {
        where: { status: { not: 'DRAFT' } },
        include: { payments: true },
        orderBy: { issueDate: 'desc' },
      },
      payments: { orderBy: { receivedAt: 'desc' }, take: 5 },
    },
  })

  const total = await prisma.client.count({ where })

  const data = clients.map(client => {
    const totalInvoiced = client.invoices.reduce((sum, inv) => sum + Number(inv.amount), 0)
    const totalPaid = client.invoices.reduce((sum, inv) =>
      sum + inv.payments.reduce((pSum, p) => pSum + Number(p.amount), 0), 0)

    const paidInvoices = client.invoices.filter(inv => inv.status === 'PAID').length
    const avgPaymentDelay = client.invoices
      .filter(inv => inv.status === 'PAID' && inv.paidAt)
      .reduce((sum, inv) => {
        const delay = (new Date(inv.paidAt!).getTime() - new Date(inv.dueDate).getTime()) / (1000 * 60 * 60 * 24)
        return sum + Math.max(0, delay)
      }, 0) / Math.max(1, paidInvoices)

    return {
      id: client.id,
      name: client.name,
      company: client.company,
      email: client.email,
      totalInvoiced,
      totalPaid,
      outstandingBalance: totalInvoiced - totalPaid,
      invoiceCount: client.invoices.length,
      paidInvoiceCount: paidInvoices,
      avgPaymentDelay: Math.round(avgPaymentDelay * 10) / 10,
      recentPayments: client.payments.map(p => ({
        id: p.id,
        amount: Number(p.amount),
        currency: p.currency,
        method: p.method,
        receivedAt: p.receivedAt,
      })),
    }
  })

  res.json({
    clients: data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}))

export default router