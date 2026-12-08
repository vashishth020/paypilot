import type { VercelRequest, VercelResponse } from '@vercel/node'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2023-10-16',
})

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const sig = req.headers['stripe-signature']!
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!

  let event: Stripe.Event

  try {
    // Vercel automatically parses the body, so we need the raw body
    const rawBody = (req as any).rawBody || JSON.stringify(req.body)
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret)
  } catch (err) {
    console.error('Webhook signature verification failed:', err)
    return res.status(400).send(`Webhook Error: ${err}`)
  }

  // Forward to Supabase Edge Function for processing
  try {
    await fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/stripe-webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'stripe-signature': sig,
      },
      body: JSON.stringify(event),
    })
  } catch (error) {
    console.error('Failed to forward to Supabase:', error)
  }

  res.json({ received: true })
}

// Disable body parsing for raw body access
export const config = {
  api: {
    bodyParser: false,
  },
}