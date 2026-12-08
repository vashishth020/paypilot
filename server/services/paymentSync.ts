// Payment Sync Service
// Handles Stripe webhook events and payment status synchronization

import Stripe from 'stripe'
import { prisma } from '../index.js'
import { logActivity } from './activity.js'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-06-20',
})

export function startPaymentSync(): void {
  console.log('💳 Starting payment sync service')
  // This service handles webhook processing
  // The actual webhook handler is in routes/webhooks.ts
}

export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  // Check if already processed (idempotency)
  const existing = await prisma.webhookEvent.findUnique({
    where: { eventId: event.id },
  })

  if (existing?.processed) {
    console.log(`Event ${event.id} already processed`)
    return
  }

  // Record webhook event
  await prisma.webhookEvent.create({
    data: {
      provider: 'stripe',
      eventType: event.type,
      eventId: event.id,
      payload: event.data.object as any,
      processed: false,
    },
  })

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session)
        break
      case 'payment_intent.succeeded':
        await handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent)
        break
      case 'payment_intent.payment_failed':
        await handlePaymentIntentFailed(event.data.object as Stripe.PaymentIntent)
        break
      case 'invoice.payment_succeeded':
        await handleInvoicePaymentSucceeded(event.data.object as Stripe.Invoice)
        break
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await handleSubscriptionChange(event.data.object as Stripe.Subscription)
        break
      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice)
        break
    }

    // Mark as processed
    await prisma.webhookEvent.update({
      where: { eventId: event.id },
      data: { processed: true, processedAt: new Date() },
    })
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    await prisma.webhookEvent.update({
      where: { eventId: event.id },
      data: { processed: true, processedAt: new Date(), error: errorMessage },
    })
    throw error
  }
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  const { organizationId, invoiceId } = session.metadata || {}

  if (!organizationId || !invoiceId) {
    console.log('Checkout session missing metadata')
    return
  }

  // Check if payment already recorded
  const existingPayment = await prisma.payment.findFirst({
    where: {
      organizationId,
      invoiceId,
      stripeSessionId: session.id,
    },
  })

  if (existingPayment) return

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId },
    include: { payments: true, client: true },
  })

  if (!invoice) {
    console.log('Invoice not found for checkout session')
    return
  }

  const amount = session.amount_total ? session.amount_total / 100 : Number(invoice.amount)
  const currency = session.currency?.toUpperCase() || invoice.currency

  // Create payment record
  const payment = await prisma.payment.create({
    data: {
      organizationId,
      invoiceId: invoice.id,
      clientId: invoice.clientId,
      amount,
      currency,
      method: 'STRIPE',
      status: 'COMPLETED',
      stripePaymentIntentId: session.payment_intent as string,
      stripeSessionId: session.id,
      receivedAt: new Date(),
    },
  })

  // Update invoice status
  const totalPaid = invoice.payments.reduce((sum, p) => sum + Number(p.amount), 0) + amount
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

  // Cancel future reminders if paid
  if (newStatus === 'PAID') {
    await prisma.reminderJob.updateMany({
      where: { invoiceId: invoice.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    })
  }

  // Send payment confirmation email
  // TODO: Implement email sending

  await logActivity({
    organizationId,
    userId: null,
    action: 'STRIPE_PAYMENT_RECEIVED',
    entityType: 'Payment',
    entityId: payment.id,
    metadata: { invoiceId: invoice.id, amount, sessionId: session.id },
  })
}

async function handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent): Promise<void> {
  // This is handled by checkout.session.completed for one-time payments
  // But we handle it here for direct payment intent usage
  console.log('Payment intent succeeded:', paymentIntent.id)
}

async function handlePaymentIntentFailed(paymentIntent: Stripe.PaymentIntent): Promise<void> {
  console.log('Payment intent failed:', paymentIntent.id, paymentIntent.last_payment_error?.message)

  // Find and update payment record
  const payment = await prisma.payment.findFirst({
    where: { stripePaymentIntentId: paymentIntent.id },
  })

  if (payment) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'FAILED' },
    })
  }
}

async function handleInvoicePaymentSucceeded(stripeInvoice: Stripe.Invoice): Promise<void> {
  // For subscription invoices
  console.log('Subscription invoice payment succeeded:', stripeInvoice.id)
}

async function handleInvoicePaymentFailed(stripeInvoice: Stripe.Invoice): Promise<void> {
  console.log('Subscription invoice payment failed:', stripeInvoice.id)

  // Could trigger dunning emails, etc.
}

async function handleSubscriptionChange(subscription: Stripe.Subscription): Promise<void> {
  const organization = await prisma.organization.findFirst({
    where: { stripeCustomerId: subscription.customer as string },
  })

  if (!organization) return

  const tier = getTierFromPriceId(subscription.items.data[0]?.price.id)
  const status = mapStripeStatus(subscription.status)

  await prisma.organization.update({
    where: { id: organization.id },
    data: {
      subscriptionTier: tier,
      subscriptionStatus: status,
      subscriptionId: subscription.id,
    },
  })

  // Update subscription record
  await prisma.subscription.upsert({
    where: { organizationId: organization.id },
    create: {
      organizationId: organization.id,
      stripeSubscriptionId: subscription.id,
      stripeCustomerId: subscription.customer as string,
      status,
      tier,
      currentPeriodStart: new Date(subscription.current_period_start * 1000),
      currentPeriodEnd: new Date(subscription.current_period_end * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    },
    update: {
      status,
      tier,
      currentPeriodStart: new Date(subscription.current_period_start * 1000),
      currentPeriodEnd: new Date(subscription.current_period_end * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      cancelledAt: subscription.canceled_at ? new Date(subscription.canceled_at * 1000) : null,
    },
  })

  await logActivity({
    organizationId: organization.id,
    userId: null,
    action: 'SUBSCRIPTION_UPDATED',
    entityType: 'Subscription',
    entityId: subscription.id,
    metadata: { tier, status },
  })
}

function getTierFromPriceId(priceId?: string): 'STARTER' | 'PROFESSIONAL' | 'BUSINESS' {
  if (priceId === process.env.STRIPE_PRICE_PROFESSIONAL) return 'PROFESSIONAL'
  if (priceId === process.env.STRIPE_PRICE_BUSINESS) return 'BUSINESS'
  return 'STARTER'
}

function mapStripeStatus(status: Stripe.Subscription.Status): 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED' {
  switch (status) {
    case 'trialing': return 'TRIAL'
    case 'active': return 'ACTIVE'
    case 'past_due': return 'PAST_DUE'
    case 'canceled': return 'CANCELLED'
    case 'incomplete':
    case 'incomplete_expired':
    case 'unpaid': return 'EXPIRED'
    default: return 'EXPIRED'
  }
}