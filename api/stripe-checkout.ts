import type { VercelRequest, VercelResponse } from '@vercel/node'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2023-10-16',
})

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { tier, successUrl, cancelUrl, organizationId } = req.body

    // Define price IDs per tier
    const priceIds: Record<string, string> = {
      STARTER: process.env.STARTER_MONTHLY_PRICE_ID!,
      PROFESSIONAL: process.env.PROFESSIONAL_MONTHLY_PRICE_ID!,
      ENTERPRISE: process.env.ENTERPRISE_MONTHLY_PRICE_ID!,
    }

    const priceId = priceIds[tier]
    if (!priceId) {
      return res.status(400).json({ error: 'Invalid tier' })
    }

    // Create or retrieve Stripe customer
    // In production, you'd look up the organization's stripe_customer_id
    let customerId = req.body.customerId

    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { organization_id: organizationId },
      })
      customerId = customer.id
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        organization_id: organizationId,
        tier,
        type: 'subscription',
      },
      subscription_data: {
        metadata: {
          organization_id: organizationId,
          tier,
        },
      },
    })

    return res.status(200).json({ url: session.url })
  } catch (error) {
    console.error('Stripe checkout error:', error)
    return res.status(500).json({ error: 'Failed to create checkout session' })
  }
}