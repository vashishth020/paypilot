import { Router } from 'express'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { handleStripeEvent } from '../services/paymentSync.js'
import Stripe from 'stripe'

const router = Router()

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-06-20',
})

// Stripe webhook
router.post('/stripe', asyncHandler(async (req, res) => {
  const sig = req.headers['stripe-signature'] as string
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET

  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET not configured')
    return res.status(500).json({ error: 'Webhook secret not configured' })
  }

  let event: Stripe.Event

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret)
  } catch (err) {
    console.error('Webhook signature verification failed:', err)
    return res.status(400).json({ error: 'Invalid signature' })
  }

  try {
    await handleStripeEvent(event)
    res.json({ received: true })
  } catch (error) {
    console.error('Webhook handling error:', error)
    res.status(500).json({ error: 'Webhook handling failed' })
  }
}))

// Resend webhook
router.post('/resend', asyncHandler(async (req, res) => {
  const event = req.body

  // Verify webhook signature if needed
  // const sig = req.headers['resend-signature'] as string
  // Verify with Resend public key

  try {
    switch (event.type) {
      case 'email.sent':
        await handleResendSent(event.data)
        break
      case 'email.delivered':
        await handleResendDelivered(event.data)
        break
      case 'email.bounced':
        await handleResendBounced(event.data)
        break
      case 'email.complained':
        await handleResendComplained(event.data)
        break
      case 'email.opened':
        await handleResendOpened(event.data)
        break
      case 'email.clicked':
        await handleResendClicked(event.data)
        break
      case 'email.unsubscribed':
        await handleResendUnsubscribed(event.data)
        break
    }
    res.json({ received: true })
  } catch (error) {
    console.error('Resend webhook error:', error)
    res.status(500).json({ error: 'Webhook handling failed' })
  }
}))

async function handleResendSent(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'SENT', sentAt: new Date() },
  })
}

async function handleResendDelivered(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'DELIVERED', deliveredAt: new Date() },
  })
}

async function handleResendBounced(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'BOUNCED', bouncedAt: new Date(), error: data.reason },
  })
}

async function handleResendComplained(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'COMPLAINED', complainedAt: new Date() },
  })
}

async function handleResendOpened(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'OPENED', openedAt: new Date() },
  })
}

async function handleResendClicked(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'CLICKED', clickedAt: new Date() },
  })
}

async function handleResendUnsubscribed(data: any): Promise<void> {
  const emailId = data.email_id
  await prisma.emailLog.updateMany({
    where: { providerId: emailId },
    data: { status: 'UNSUBSCRIBED', unsubscribedAt: new Date() },
  })
}

export default router