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

async function getUserId(req: VercelRequest): Promise<string | null> {
  const authHeader = req.headers.authorization
  if (!authHeader) return null

  const token = authHeader.replace('Bearer ', '')
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) return null
  return user.id
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const orgId = await getOrgId(req)
  const userId = await getUserId(req)
  if (!orgId || !userId) return res.status(401).json({ error: 'Unauthorized' })

  const path = req.url?.split('?')[0] || ''

  try {
    // GET /settings/notifications
    if (path.endsWith('/settings/notifications') && req.method === 'GET') {
      const { data: prefs } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .eq('organization_id', orgId)
        .single()

      return res.json({
        preferences: prefs || {
          email_reminders: true,
          email_payments: true,
          email_weekly_digest: true,
          email_marketing: false,
          in_app_reminders: true,
          in_app_payments: true,
        }
      })
    }

    // PATCH /settings/notifications
    if (path.endsWith('/settings/notifications') && req.method === 'PATCH') {
      const { data: prefs, error } = await supabase
        .from('notification_preferences')
        .upsert({
          user_id: userId,
          organization_id: orgId,
          ...req.body,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,organization_id' })
        .select()
        .single()

      if (error) throw error
      return res.json({ preferences: prefs })
    }

    // POST /settings/change-password
    if (path.endsWith('/settings/change-password') && req.method === 'POST') {
      // Password changes are handled by Clerk on the frontend
      // This endpoint is a no-op for API consistency
      return res.json({ success: true })
    }

    // POST /settings/integrations/email/test
    if (path.endsWith('/settings/integrations/email/test') && req.method === 'POST') {
      const { email } = req.body
      if (!email) return res.status(400).json({ error: 'Email required' })

      // Forward to Supabase Edge Function for sending test email
      const { Resend } = await import('https://esm.sh/resend@3')
      const resend = new Resend(Deno.env.get('RESEND_API_KEY')!)

      await resend.emails.send({
        from: 'PayPilot <test@paypilot.app>',
        to: [email],
        subject: 'Test Email from PayPilot',
        html: '<p>This is a test email from PayPilot. Your email integration is working!</p>',
      })

      return res.json({ success: true })
    }

    return res.status(404).json({ error: 'Not found' })
  } catch (error) {
    console.error('Settings API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}