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
    if (path.endsWith('/subscription') && req.method === 'GET') {
      const { data: org } = await supabase
        .from('organizations')
        .select('subscription_tier, subscription_status, stripe_subscription_id, subscription_current_period_end, subscription_cancel_at_period_end')
        .eq('id', orgId)
        .single()

      if (!org) return res.status(404).json({ error: 'Organization not found' })

      return res.json({
        subscription: {
          id: org.stripe_subscription_id || 'local',
          plan: org.subscription_tier,
          status: org.subscription_status,
          currentPeriodEnd: org.subscription_current_period_end,
          cancelAtPeriodEnd: org.subscription_cancel_at_period_end,
          stripeSubscriptionId: org.stripe_subscription_id,
        }
      })
    }

    if (path.endsWith('/subscription/usage') && req.method === 'GET') {
      const periodStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]

      const { data: usage } = await supabase
        .from('subscription_usage')
        .select('*')
        .eq('organization_id', orgId)
        .eq('period_start', periodStart)
        .single()

      return res.json({
        usage: usage || {
          invoices_count: 0,
          clients_count: 0,
          ai_messages_count: 0,
          emails_sent: 0,
        }
      })
    }

    if (path.endsWith('/subscription/limits') && req.method === 'GET') {
      const { data: org } = await supabase
        .from('organizations')
        .select('subscription_tier')
        .eq('id', orgId)
        .single()

      const tierLimits: Record<string, any> = {
        STARTER: { invoicesPerMonth: 50, maxClients: 100, aiMessagesPerMonth: 10, emailsPerMonth: 500, teamMembers: 1 },
        PROFESSIONAL: { invoicesPerMonth: 500, maxClients: 1000, aiMessagesPerMonth: 100, emailsPerMonth: 5000, teamMembers: 3 },
        ENTERPRISE: { invoicesPerMonth: -1, maxClients: -1, aiMessagesPerMonth: -1, emailsPerMonth: -1, teamMembers: -1 },
      }

      const limits = tierLimits[org?.subscription_tier || 'STARTER'] || tierLimits.STARTER
      return res.json({ limits })
    }

    if (path.endsWith('/subscription/history') && req.method === 'GET') {
      const limit = parseInt(req.query.limit as string) || 20

      const { data: payments } = await supabase
        .from('payments')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(limit)

      const history = payments?.map(p => ({
        id: p.id,
        amount: p.amount,
        currency: p.currency,
        description: p.reference || 'Payment',
        status: p.status.toLowerCase(),
        createdAt: p.created_at,
        invoicePdfUrl: null,
      })) || []

      return res.json({ history })
    }

    if (path.endsWith('/subscription/checkout') && req.method === 'POST') {
      // Forward to Supabase Edge Function
      const response = await fetch(`${supabaseUrl}/functions/v1/create-checkout-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ ...req.body, organizationId: orgId }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to create checkout session')
      return res.json(data)
    }

    if (path.endsWith('/subscription/portal') && req.method === 'POST') {
      const response = await fetch(`${supabaseUrl}/functions/v1/create-portal-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ organizationId: orgId, returnUrl: req.body.returnUrl }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to create portal session')
      return res.json(data)
    }

    if (path.endsWith('/subscription/cancel') && req.method === 'POST') {
      const response = await fetch(`${supabaseUrl}/functions/v1/cancel-subscription`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ organizationId: orgId, cancelAtPeriodEnd: true }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to cancel subscription')
      return res.json(data)
    }

    if (path.endsWith('/subscription/reactivate') && req.method === 'POST') {
      const response = await fetch(`${supabaseUrl}/functions/v1/cancel-subscription`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ organizationId: orgId, cancelAtPeriodEnd: false }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to reactivate subscription')
      return res.json(data)
    }

    return res.status(404).json({ error: 'Not found' })
  } catch (error) {
    console.error('Subscription API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}