import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'
import Stripe from 'stripe'

const router = Router()

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-06-20',
})

const createPaymentSchema = z.object({
  invoiceId: z.string().cuid().optional(),
  clientId: z.string().cuid().optional(),
  amount: z.number().positive(),
  currency: z.string().length(3).default('USD'),
  method: z.enum(['STRIPE', 'BANK_TRANSFER', 'CASH', 'CHECK', 'WIRE', 'OTHER']),
  reference: z.string().optional(),
  notes: z.string().optional(),
  receivedAt: z.string().datetime().optional(),
})

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  clientId: z.string().cuid().optional(),
  invoiceId: z.string().cuid().optional(),
  method: z.enum(['STRIPE', 'BANK_TRANSFER', 'CASH', 'CHECK', 'WIRE', 'OTHER']).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
})

// List payments
router.get('/', asyncHandler(async (req: AuthRequest, res) => {
  const { page, limit, clientId, invoiceId, method, startDate, endDate } = querySchema.parse(req.query)
  const skip = (page - 1) * limit

  const where: any = { organizationId: req.organization!.id }

  if (clientId) where.clientId = clientId
  if (invoiceId) where.invoiceId = invoiceId
  if (method) where.method = method
  if (startDate || endDate) {
    where.receivedAt = {}
    if (startDate) where.receivedAt.gte = new Date(startDate)
    if (endDate) where.receivedAt.lte = new Date(endDate)
  }

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { receivedAt: 'desc' },
      skip,
      take: limit,
      include: {
        client: { select: { id: true, name: true, company: true, email: true } },
        invoice: { select: { id: true, invoiceNumber: true, amount: true, currency: true } },
      },
    }),
    prisma.payment.count({ where }),
  ])

  res.json({
    payments,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}))

// Get payment details
router.get('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const payment = await prisma.payment.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: {
      client: true,
      invoice: { include: { client: true } },
    },
  })

  if (!payment) {
    throw new AppError(404, 'Payment not found', 'NOT_FOUND')
  }

  res.json({ payment })
}))

// Create manual payment
router.post('/', asyncHandler(async (req: AuthRequest, res) => {
  const data = createPaymentSchema.parse(req.body)

  if (!data.invoiceId && !data.clientId) {
    throw new AppError(400, 'Either invoiceId or clientId is required', 'MISSING_REFERENCE')
  }

  let invoice: any = null
  let clientId = data.clientId

  if (data.invoiceId) {
    invoice = await prisma.invoice.findFirst({
      where: { id: data.invoiceId, organizationId: req.organization!.id },
      include: { payments: true },
    })
    if (!invoice) {
      throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
    }
    clientId = invoice.clientId

    // Check amount doesn't exceed outstanding
    const totalPaid = invoice.payments.reduce((sum: number, p: any) => sum + Number(p.amount), 0)
    const outstanding = Number(invoice.amount) - totalPaid
    if (data.amount > outstanding + 0.01) {
      throw new AppError(400, 'Payment exceeds outstanding balance', 'AMOUNT_EXCEEDS')
    }
  } else if (data.clientId) {
    const client = await prisma.client.findFirst({
      where: { id: data.clientId, organizationId: req.organization!.id },
    })
    if (!client) {
      throw new AppError(404, 'Client not found', 'CLIENT_NOT_FOUND')
    }
  }

  const payment = await prisma.payment.create({
    data: {
      organizationId: req.organization!.id,
      invoiceId: data.invoiceId,
      clientId,
      amount: data.amount,
      currency: data.currency,
      method: data.method,
      status: 'COMPLETED',
      reference: data.reference,
      notes: data.notes,
      receivedAt: data.receivedAt ? new Date(data.receivedAt) : new Date(),
    },
  })

  // Update invoice status if linked
  if (invoice) {
    const totalPaid = invoice.payments.reduce((sum: number, p: any) => sum + Number(p.amount), 0) + data.amount
    let newStatus = invoice.status
    if (totalPaid >= Number(invoice.amount) - 0.01) {
      newStatus = 'PAID'
    } else if (totalPaid > 0) {
      newStatus = 'PARTIALLY_PAID'
    }

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: newStatus,
        paidAt: newStatus === 'PAID' ? new Date() : null,
      },
    })

    // Cancel reminders if paid
    if (newStatus === 'PAID') {
      await prisma.reminderJob.updateMany({
        where: { invoiceId: invoice.id, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      })
    }
  }

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'PAYMENT_CREATED',
    entityType: 'Payment',
    entityId: payment.id,
    metadata: { invoiceId: data.invoiceId, amount: data.amount, method: data.method },
  })

  res.status(201).json({ payment })
}))

// Create Stripe Checkout Session
router.post('/stripe/checkout', asyncHandler(async (req: AuthRequest, res) => {
  const { invoiceId, successUrl, cancelUrl } = z.object({
    invoiceId: z.string().cuid(),
    successUrl: z.string().url(),
    cancelUrl: z.string().url(),
  }).parse(req.body)

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId: req.organization!.id },
    include: { client: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
    throw new AppError(400, 'Cannot create checkout for this invoice', 'INVALID_STATUS')
  }

  // Calculate outstanding amount
  const totalPaid = invoice.payments?.reduce((sum: number, p: any) => sum + Number(p.amount), 0) || 0
  const outstanding = Number(invoice.amount) - totalPaid

  if (outstanding <= 0) {
    throw new AppError(400, 'No outstanding balance', 'NO_BALANCE')
  }

  // Create or get Stripe customer
  let stripeCustomerId = req.organization!.stripeCustomerId
  if (!stripeCustomerId) {
    const customer = await stripe.customers.create({
      email: invoice.client.email,
      name: invoice.client.name,
      metadata: { organizationId: req.organization!.id, clientId: invoice.clientId },
    })
    stripeCustomerId = customer.id
    await prisma.organization.update({
      where: { id: req.organization!.id },
      data: { stripeCustomerId },
    })
  }

  // Create checkout session
  const session = await stripe.checkout.sessions.create({
    customer: stripeCustomerId,
    payment_method_types: ['card'],
    line_items: [{
      price_data: {
        currency: invoice.currency.toLowerCase(),
        product_data: {
          name: `Invoice ${invoice.invoiceNumber}`,
          description: invoice.notes || undefined,
        },
        unit_amount: Math.round(outstanding * 100), // Convert to cents
      },
      quantity: 1,
    }],
    mode: 'payment',
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: {
      organizationId: req.organization!.id,
      invoiceId: invoice.id,
      type: 'invoice_payment',
    },
    invoice_creation: {
      enabled: true,
      invoice_data: {
        metadata: { organizationId: req.organization!.id, invoiceId: invoice.id },
      },
    },
  })

  res.json({ sessionId: session.id, url: session.url })
}))

// Stripe portal session for billing management
router.post('/stripe/portal', asyncHandler(async (req: AuthRequest, res) => {
  if (!req.organization!.stripeCustomerId) {
    throw new AppError(400, 'No Stripe customer', 'NO_STRIPE_CUSTOMER')
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: req.organization!.stripeCustomerId,
    return_url: `${process.env.CLIENT_URL}/settings/billing`,
  })

  res.json({ url: session.url })
}))

export default router