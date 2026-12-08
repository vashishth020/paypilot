import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.VITE_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authHeader = req.headers.authorization
  if (!authHeader) return res.status(401).json({ error: 'Unauthorized' })

  const token = authHeader.replace('Bearer ', '')
  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: 'Unauthorized' })

  try {
    // Get user's organization from Clerk claim (synced via webhook)
    const orgId = (req as any).headers?.['x-org-id'] || req.query.orgId

    if (req.method === 'GET') {
      const { data: org } = await supabase
        .from('organizations')
        .select('*')
        .eq('id', orgId)
        .single()

      if (!org) return res.status(404).json({ error: 'Organization not found' })

      return res.json({ organization: org })
    }

    if (req.method === 'PATCH') {
      const { data: membership } = await supabase
        .from('memberships')
        .select('role')
        .eq('organization_id', orgId)
        .eq('user_id', user.id)
        .single()

      if (!membership || !['owner', 'admin'].includes(membership.role)) {
        return res.status(403).json({ error: 'Forbidden' })
      }

      const updates = req.body
      const { data: org, error } = await supabase
        .from('organizations')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', orgId)
        .select()
        .single()

      if (error) throw error
      return res.json({ organization: org })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('Organization API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}