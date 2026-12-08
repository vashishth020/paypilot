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

const TIER_LIMITS = {
  STARTER: { invoices: 50, clients: 100, aiReminders: 20, teamMembers: 1 },
  PROFESSIONAL: { invoices: 500, clients: 500, aiReminders: 200, teamMembers: 5 },
  BUSINESS: { invoices: 5000, clients: 5000, aiReminders: 2000, teamMembers: 20 },
}

const PRICE_IDS = {
  STARTER: process.env.STRIPE_PRICE_STARTER,
  PROFESSIONAL: process.env.STRIPE_PRICE_PROFESSIONAL,
  BUSINESS: process.env.STRIPE_PRICE_BUSINESS,
}

// Get current subscription
router.get('/', asyncHandler(async (req: AuthRequest, res) => {
  const subscription = await prisma.subscription.findUnique({
    where: { organizationId: req.organization!.id },
  })

  const org = req.organization!
  const limits = TIER_LIMITS[org.subscriptionTier as keyof typeof TIER_LIMITS] || TIER_LIMITS.STARTER

  // Get current usage
  const [invoiceCount, clientCount, aiReminderCount, memberCount] = await Promise.all([
    prisma.invoice.count({ where: { organizationId: org.id } }),
    prisma.client.count({ where: { organizationId: org.id, archived: false } }),
    prisma.aIGeneratedMessage.count({ where: { organizationId: org.id, type: 'REMINDER' } }),
    prisma.membership.count({ where: { organizationId: org.id, acceptedAt: { not: null } } }),
  ])

  res.json({
    subscription: {
      tier: org.subscriptionTier,
      status: org.subscriptionStatus,
      trialEndsAt: org.trialEndsAt,
      currentPeriodEnd: subscription?.currentPeriodEnd,
      cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd,
    },
    limits,
    usage: {
      invoices: invoiceCount,
      clients: clientCount,
      aiReminders: aiReminderCount,
      teamMembers: memberCount,
    },
  })
}))

// Get subscription plans
router.get('/plans', asyncHandler(async (req: AuthRequest, res) => {
  res.json({
    plans: [
      {
        tier: 'STARTER',
        name: 'Starter',
        price: 1900, // cents
        priceDisplay: '$19/month',
        features: [
          'Up to 50 invoices/month',
          'Up to 100 clients',
          'Basic reminder automation',
          'Email tracking',
          'Payment recording',
          'Basic analytics',
          '1 team member',
        ],
        limits: TIER_LIMITS.STARTER,
      },
      {
        tier: 'PROFESSIONAL',
        name: 'Professional',
        price: 4900,
        priceDisplay: '$49/month',
        features: [
          'Up to 500 invoices/month',
          'Up to 500 clients',
          'AI-powered reminder generation',
          'Advanced reminder schedules',
          'Advanced analytics & reports',
          'Client payment history',
          '5 team members',
          'Priority support',
        ],
        limits: TIER_LIMITS.PROFESSIONAL,
      },
      {
        tier: 'BUSINESS',
        name: 'Business',
        price: 9900,
        priceDisplay: '$99/month',
        features: [
          'Up to 5,000 invoices/month',
          'Up to 5,000 clients',
          'AI response assistant',
          'Custom reminder templates',
          'Advanced reporting & exports',
          'Team collaboration',
          '20 team members',
          'Dedicated support',
          'API access',
        ],
        limits: TIER_LIMITS.BUSINESS,
      },
    ],
  })
}))

// Create checkout session for subscription
router.post('/checkout', asyncHandler(async (req: AuthRequest, res) => {
  const { tier, successUrl, cancelUrl } = z.object({
    tier: z.enum(['STARTER', 'PROFESSIONAL', 'BUSINESS']),
    successUrl: z.string().url(),
    cancelUrl: z.string().url(),
  }).parse(req.body)

  const org = req.organization!

  if (!org.stripeCustomerId) {
    const customer = await stripe.customers.create({
      email: req.user!.email,
      name: org.name,
      metadata: { organizationId: org.id },
    })
    await prisma.organization.update({
      where: { id: org.id },
      data: { stripeCustomerId: customer.id },
    })
    org.stripeCustomerId = customer.id
  }

  const priceId = PRICE_IDS[tier as keyof typeof PRICE_IDS]
  if (!priceId) {
    throw new AppError(400, 'Invalid tier', 'INVALID_TIER')
  }

  const session = await stripe.checkout.sessions.create({
    customer: org.stripeCustomerId,
    payment_method_types: ['card'],
    line_items: [{ price: priceId, quantity: 1 }],
    mode: 'subscription',
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: { organizationId: org.id, tier },
    subscription_data: {
      metadata: { organizationId: org.id },
    },
  })

  res.json({ sessionId: session.id, url: session.url })
}))

// Create portal session for subscription management
router.post('/portal', asyncHandler(async (req: AuthRequest, res) => {
  const org = req.organization!

  if (!org.stripeCustomerId) {
    throw new AppError(400, 'No billing account found', 'NO_STRIPE_CUSTOMER')
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: org.stripeCustomerId,
    return_url: `${process.env.CLIENT_URL}/settings/billing`,
  })

  res.json({ url: session.url })
}))

// Cancel subscription (at period end)
router.post('/cancel', asyncHandler(async (req: AuthRequest, res) => {
  const org = req.organization!

  if (!org.subscriptionId) {
    throw new AppError(400, 'No active subscription', 'NO_SUBSCRIPTION')
  }

  await stripe.subscriptions.update(org.subscriptionId, {
    cancel_at_period_end: true,
  })

  await prisma.subscription.update({
    where: { organizationId: org.id },
    data: { cancelAtPeriodEnd: true },
  })

  await logActivity({
    organizationId: org.id,
    userId: req.user!.id,
    action: 'SUBSCRIPTION_CANCEL_SCHEDULED',
    entityType: 'Subscription',
    entityId: org.subscriptionId,
  })

  res.json({ message: 'Subscription will be cancelled at the end of the billing period' })
}))

// Reactivate subscription
router.post('/reactivate', asyncHandler(async (req: AuthRequest, res) => {
  const org = req.organization!

  if (!org.subscriptionId) {
    throw new AppError(400, 'No subscription to reactivate', 'NO_SUBSCRIPTION')
  }

  await stripe.subscriptions.update(org.subscriptionId, {
    cancel_at_period_end: false,
  })

  await prisma.subscription.update({
    where: { organizationId: org.id },
    data: { cancelAtPeriodEnd: false },
  })

  await logActivity({
    organizationId: org.id,
    userId: req.user!.id,
    action: 'SUBSCRIPTION_REACTIVATED',
    entityType: 'Subscription',
    entityId: org.subscriptionId,
  })

  res.json({ message: 'Subscription reactivated' })
}))

// Get billing history
router.get('/history', asyncHandler(async (req: AuthRequest, res) => {
  const { page = 1, limit = 20 } = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  }).parse(req.query)

  const org = req.organization!

  if (!org.stripeCustomerId) {
    return res.json({ invoices: [], pagination: { page, limit, total: 0, totalPages: 0 } })
  }

  const invoices = await stripe.invoices.list({
    customer: org.stripeCustomerId,
    limit: limit * page,
  })

  const paginated = invoices.data.slice((page - 1) * limit, page * limit)

  res.json({
    invoices: paginated.map(inv => ({
      id: inv.id,
      amount: inv.amount_paid,
      currency: inv.currency,
      status: inv.status,
      date: new Date(inv.created * 1000),
      pdfUrl: inv.invoice_pdf,
      hostedUrl: inv.hosted_invoice_url,
    })),
    pagination: { page, limit, total: invoices.data.length, totalPages: Math.ceil(invoices.data.length / limit) },
  })
}))

// Check usage limits
router.get('/limits/check', asyncHandler(async (req: AuthRequest, res) => {
  const org = req.organization!
  const limits = TIER_LIMITS[org.subscriptionTier as keyof typeof TIER_LIMITS] || TIER_LIMITS.STARTER

  const [invoiceCount, clientCount, aiReminderCount, memberCount] = await Promise.all([
    prisma.invoice.count({ where: { organizationId: org.id } }),
    prisma.client.count({ where: { organizationId: org.id, archived: false } }),
    prisma.aIGeneratedMessage.count({ where: { organizationId: org.id, type: 'REMINDER' } }),
    prisma.membership.count({ where: { organizationId: org.id, acceptedAt: { not: null } } }),
  ])

  const usage = {
    invoices: { used: invoiceCount, limit: limits.invoices, exceeded: invoiceCount >= limits.invoices },
    clients: { used: clientCount, limit: limits.clients, exceeded: clientCount >= limits.clients },
    aiReminders: { used: aiReminderCount, limit: limits.aiReminders, exceeded: aiReminderCount >= limits.aiReminders },
    teamMembers: { used: memberCount, limit: limits.teamMembers, exceeded: memberCount >= limits.teamMembers },
  }

  res.json({ usage })
}))

export default router