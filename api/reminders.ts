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
    // GET /reminders/rules
    if (path.endsWith('/reminders/rules') && req.method === 'GET') {
      const { data: rules } = await supabase
        .from('reminder_rules')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })

      return res.json({ rules: rules || [] })
    }

    // POST /reminders/rules
    if (path.endsWith('/reminders/rules') && req.method === 'POST') {
      const { data: rule, error } = await supabase
        .from('reminder_rules')
        .insert({ ...req.body, organization_id: orgId })
        .select()
        .single()

      if (error) throw error
      return res.json({ rule })
    }

    // PATCH /reminders/rules/:id
    if (path.match(/\/reminders\/rules\/([^\/]+)$/) && req.method === 'PATCH') {
      const id = path.split('/').pop()
      const { data: rule, error } = await supabase
        .from('reminder_rules')
        .update({ ...req.body, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('organization_id', orgId)
        .select()
        .single()

      if (error) throw error
      return res.json({ rule })
    }

    // DELETE /reminders/rules/:id
    if (path.match(/\/reminders\/rules\/([^\/]+)$/) && req.method === 'DELETE') {
      const id = path.split('/').pop()
      const { error } = await supabase
        .from('reminder_rules')
        .delete()
        .eq('id', id)
        .eq('organization_id', orgId)

      if (error) throw error
      return res.status(204).send()
    }

    // POST /reminders/rules/:id/toggle
    if (path.match(/\/reminders\/rules\/([^\/]+)\/toggle$/) && req.method === 'POST') {
      const id = path.split('/').slice(-2)[0]
      const { data: rule } = await supabase
        .from('reminder_rules')
        .select('is_active')
        .eq('id', id)
        .eq('organization_id', orgId)
        .single()

      const { data: updated, error } = await supabase
        .from('reminder_rules')
        .update({ is_active: !rule?.is_active, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('organization_id', orgId)
        .select()
        .single()

      if (error) throw error
      return res.json({ rule: updated })
    }

    // GET /reminders/jobs
    if (path.endsWith('/reminders/jobs') && req.method === 'GET') {
      const limit = parseInt(req.query.limit as string) || 50
      const status = req.query.status as string

      let query = supabase
        .from('reminder_jobs')
        .select('*, invoice:invoices(invoice_number, amount, currency, due_date, client:clients(name, email))')
        .eq('organization_id', orgId)
        .order('scheduled_for', { ascending: false })
        .limit(limit)

      if (status) query = query.eq('status', status)

      const { data: jobs } = await query
      return res.json({ jobs: jobs || [] })
    }

    // POST /reminders/trigger
    if (path.endsWith('/reminders/trigger') && req.method === 'POST') {
      const { invoiceId, ruleId } = req.body
      if (!invoiceId || !ruleId) return res.status(400).json({ error: 'invoiceId and ruleId required' })

      // Create a reminder job for immediate execution
      const { data: job, error } = await supabase
        .from('reminder_jobs')
        .insert({
          organization_id: orgId,
          invoice_id: invoiceId,
          rule_id: ruleId,
          scheduled_for: new Date().toISOString(),
          status: 'PENDING',
          idempotency_key: `manual_${invoiceId}_${ruleId}_${Date.now()}`,
        })
        .select()
        .single()

      if (error) throw error

      // Trigger the reminder scheduler
      await fetch(`${supabaseUrl}/functions/v1/reminder-scheduler`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
      })

      return res.json({ job })
    }

    // DELETE /reminders/jobs/:id
    if (path.match(/\/reminders\/jobs\/([^\/]+)$/) && req.method === 'DELETE') {
      const id = path.split('/').pop()
      const { error } = await supabase
        .from('reminder_jobs')
        .delete()
        .eq('id', id)
        .eq('organization_id', orgId)

      if (error) throw error
      return res.status(204).send()
    }

    return res.status(404).json({ error: 'Not found' })
  } catch (error) {
    console.error('Reminders API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}