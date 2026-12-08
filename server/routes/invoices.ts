import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'
import { calculateInvoiceTotals, generateInvoiceNumber } from '../services/invoiceUtils.js'
import { scheduleRemindersForInvoice } from '../services/reminderScheduler.js'

const router = Router()

const invoiceItemSchema = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive().default(1),
  unitPrice: z.number().positive(),
})

const createInvoiceSchema = z.object({
  clientId: z.string().cuid(),
  invoiceNumber: z.string().max(50).optional(),
  issueDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  currency: z.string().length(3).default('USD'),
  notes: z.string().optional(),
  paymentTerms: z.number().int().min(0).max(365).default(30),
  items: z.array(invoiceItemSchema).min(1),
  status: z.enum(['DRAFT', 'SENT']).default('DRAFT'),
})

const updateInvoiceSchema = createInvoiceSchema.partial().omit({ clientId: true })

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['DRAFT', 'SENT', 'PENDING', 'OVERDUE', 'PARTIALLY_PAID', 'PAID', 'CANCELLED']).optional(),
  clientId: z.string().cuid().optional(),
  search: z.string().optional(),
  sortBy: z.enum(['invoiceNumber', 'issueDate', 'dueDate', 'amount', 'status', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
})

// List invoices
router.get('/', asyncHandler(async (req: AuthRequest, res) => {
  const { page, limit, status, clientId, search, sortBy, sortOrder, startDate, endDate } = querySchema.parse(req.query)
  const skip = (page - 1) * limit

  const where: any = { organizationId: req.organization!.id }

  if (status) where.status = status
  if (clientId) where.clientId = clientId
  if (startDate || endDate) {
    where.issueDate = {}
    if (startDate) where.issueDate.gte = new Date(startDate)
    if (endDate) where.issueDate.lte = new Date(endDate)
  }
  if (search) {
    where.OR = [
      { invoiceNumber: { contains: search, mode: 'insensitive' } },
      { client: { name: { contains: search, mode: 'insensitive' } } },
      { client: { company: { contains: search, mode: 'insensitive' } } },
    ]
  }

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit,
      include: {
        client: { select: { id: true, name: true, company: true, email: true } },
        items: true,
        payments: { select: { amount: true, currency: true, receivedAt: true } },
      },
    }),
    prisma.invoice.count({ where }),
  ])

  // Calculate paid amounts and outstanding
  const invoicesWithTotals = invoices.map(inv => {
    const totalPaid = inv.payments.reduce((sum, p) => sum + Number(p.amount), 0)
    const outstanding = Number(inv.amount) - totalPaid
    return {
      ...inv,
      totalPaid,
      outstanding: Math.max(0, outstanding),
      isOverdue: inv.status !== 'PAID' && inv.status !== 'CANCELLED' && new Date(inv.dueDate) < new Date(),
    }
  })

  res.json({
    invoices: invoicesWithTotals,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}))

// Get invoice with full details
router.get('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: {
      client: true,
      items: { orderBy: { sortOrder: 'asc' } },
      payments: { orderBy: { receivedAt: 'desc' } },
      reminderJobs: { include: { rule: true } },
    },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  const totalPaid = invoice.payments.reduce((sum, p) => sum + Number(p.amount), 0)
  const outstanding = Number(invoice.amount) - totalPaid

  res.json({
    invoice: {
      ...invoice,
      totalPaid,
      outstanding: Math.max(0, outstanding),
      isOverdue: invoice.status !== 'PAID' && invoice.status !== 'CANCELLED' && new Date(invoice.dueDate) < new Date(),
    },
  })
}))

// Create invoice
router.post('/', asyncHandler(async (req: AuthRequest, res) => {
  const data = createInvoiceSchema.parse(req.body)

  // Verify client belongs to organization
  const client = await prisma.client.findFirst({
    where: { id: data.clientId, organizationId: req.organization!.id },
  })
  if (!client) {
    throw new AppError(404, 'Client not found', 'CLIENT_NOT_FOUND')
  }

  // Generate invoice number if not provided
  let invoiceNumber = data.invoiceNumber
  if (!invoiceNumber) {
    invoiceNumber = await generateInvoiceNumber(req.organization!.id)
  } else {
    // Check for duplicate
    const existing = await prisma.invoice.findFirst({
      where: { organizationId: req.organization!.id, invoiceNumber },
    })
    if (existing) {
      throw new AppError(409, 'Invoice number already exists', 'DUPLICATE_INVOICE_NUMBER')
    }
  }

  // Calculate totals
  const { amount } = calculateInvoiceTotals(data.items)

  const invoice = await prisma.invoice.create({
    data: {
      organizationId: req.organization!.id,
      clientId: data.clientId,
      invoiceNumber,
      issueDate: new Date(data.issueDate),
      dueDate: new Date(data.dueDate),
      amount,
      currency: data.currency,
      notes: data.notes,
      paymentTerms: data.paymentTerms,
      status: data.status,
      items: {
        create: data.items.map((item, index) => ({
          ...item,
          amount: item.quantity * item.unitPrice,
          sortOrder: index,
        })),
      },
      sentAt: data.status === 'SENT' ? new Date() : null,
    },
    include: { items: true, client: true },
  })

  // Schedule reminders if sent
  if (data.status === 'SENT') {
    await scheduleRemindersForInvoice(invoice.id)
  }

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'INVOICE_CREATED',
    entityType: 'Invoice',
    entityId: invoice.id,
    metadata: { invoiceNumber, amount: Number(amount), clientId: data.clientId },
  })

  res.status(201).json({ invoice })
}))

// Update invoice (only draft or sent with no payments)
router.patch('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const data = updateInvoiceSchema.parse(req.body)

  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: { payments: true, items: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  // Check if invoice can be edited
  const hasPayments = invoice.payments.length > 0
  if (hasPayments && (data.items || data.amount)) {
    throw new AppError(400, 'Cannot modify invoice with payments', 'HAS_PAYMENTS')
  }

  // Check for duplicate invoice number
  if (data.invoiceNumber && data.invoiceNumber !== invoice.invoiceNumber) {
    const existing = await prisma.invoice.findFirst({
      where: { organizationId: req.organization!.id, invoiceNumber: data.invoiceNumber },
    })
    if (existing) {
      throw new AppError(409, 'Invoice number already exists', 'DUPLICATE_INVOICE_NUMBER')
    }
  }

  let updateData: any = { ...data }
  if (data.issueDate) updateData.issueDate = new Date(data.issueDate)
  if (data.dueDate) updateData.dueDate = new Date(data.dueDate)
  if (data.status === 'SENT' && invoice.status !== 'SENT') {
    updateData.sentAt = new Date()
  }

  // Handle items update
  if (data.items) {
    const { amount } = calculateInvoiceTotals(data.items)
    updateData.amount = amount
    updateData.items = {
      deleteMany: {},
      create: data.items.map((item, index) => ({
        ...item,
        amount: item.quantity * item.unitPrice,
        sortOrder: index,
      })),
    }
  }

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: updateData,
    include: { items: true, client: true },
  })

  // Schedule reminders if newly sent
  if (data.status === 'SENT' && invoice.status !== 'SENT') {
    await scheduleRemindersForInvoice(updated.id)
  }

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'INVOICE_UPDATED',
    entityType: 'Invoice',
    entityId: invoice.id,
    metadata: data,
  })

  res.json({ invoice: updated })
}))

// Send invoice (change status to SENT)
router.patch('/:id/send', asyncHandler(async (req: AuthRequest, res) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: { client: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  if (invoice.status !== 'DRAFT') {
    throw new AppError(400, 'Only draft invoices can be sent', 'INVALID_STATUS')
  }

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: { status: 'SENT', sentAt: new Date() },
  })

  await scheduleRemindersForInvoice(invoice.id)

  // TODO: Send invoice email to client

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'INVOICE_SENT',
    entityType: 'Invoice',
    entityId: invoice.id,
  })

  res.json({ invoice: updated })
}))

// Cancel invoice
router.patch('/:id/cancel', asyncHandler(async (req: AuthRequest, res) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: { payments: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  if (invoice.status === 'PAID') {
    throw new AppError(400, 'Cannot cancel paid invoice', 'INVALID_STATUS')
  }

  if (invoice.payments.length > 0) {
    throw new AppError(400, 'Cannot cancel invoice with payments. Refund first.', 'HAS_PAYMENTS')
  }

  // Cancel pending reminder jobs
  await prisma.reminderJob.updateMany({
    where: { invoiceId: invoice.id, status: 'PENDING' },
    data: { status: 'CANCELLED' },
  })

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: { status: 'CANCELLED', cancelledAt: new Date() },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'INVOICE_CANCELLED',
    entityType: 'Invoice',
    entityId: invoice.id,
  })

  res.json({ invoice: updated })
}))

// Delete invoice (only draft with no payments)
router.delete('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: { payments: true, reminderJobs: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  if (invoice.status !== 'DRAFT') {
    throw new AppError(400, 'Only draft invoices can be deleted', 'INVALID_STATUS')
  }

  if (invoice.payments.length > 0) {
    throw new AppError(400, 'Cannot delete invoice with payments', 'HAS_PAYMENTS')
  }

  // Delete reminder jobs
  await prisma.reminderJob.deleteMany({ where: { invoiceId: invoice.id } })

  await prisma.invoice.delete({ where: { id: invoice.id } })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'INVOICE_DELETED',
    entityType: 'Invoice',
    entityId: invoice.id,
  })

  res.json({ message: 'Invoice deleted' })
}))

// Record manual payment
router.post('/:id/payments', asyncHandler(async (req: AuthRequest, res) => {
  const { amount, method, reference, notes, receivedAt } = z.object({
    amount: z.number().positive(),
    method: z.enum(['BANK_TRANSFER', 'CASH', 'CHECK', 'WIRE', 'OTHER']),
    reference: z.string().optional(),
    notes: z.string().optional(),
    receivedAt: z.string().datetime().optional(),
  }).parse(req.body)

  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: { payments: true, client: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  if (invoice.status === 'CANCELLED') {
    throw new AppError(400, 'Cannot record payment on cancelled invoice', 'INVALID_STATUS')
  }

  const totalPaid = invoice.payments.reduce((sum, p) => sum + Number(p.amount), 0)
  const newTotalPaid = totalPaid + amount

  if (newTotalPaid > Number(invoice.amount) + 0.01) { // Allow small rounding
    throw new AppError(400, 'Payment exceeds invoice amount', 'AMOUNT_EXCEEDS')
  }

  const payment = await prisma.payment.create({
    data: {
      organizationId: req.organization!.id,
      invoiceId: invoice.id,
      clientId: invoice.clientId,
      amount,
      currency: invoice.currency,
      method,
      status: 'COMPLETED',
      reference,
      notes,
      receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
    },
  })

  // Update invoice status
  let newStatus: any = invoice.status
  if (newTotalPaid >= Number(invoice.amount) - 0.01) {
    newStatus = 'PAID'
  } else if (newTotalPaid > 0) {
    newStatus = 'PARTIALLY_PAID'
  }

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      status: newStatus,
      paidAt: newStatus === 'PAID' ? new Date() : null,
    },
  })

  // Cancel future reminders if paid
  if (newStatus === 'PAID') {
    await prisma.reminderJob.updateMany({
      where: { invoiceId: invoice.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    })
  }

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'PAYMENT_RECORDED',
    entityType: 'Payment',
    entityId: payment.id,
    metadata: { invoiceId: invoice.id, amount, method },
  })

  res.status(201).json({ payment })
}))

export default router