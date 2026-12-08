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

async function proxyToSupabase(functionName: string, body: any, orgId: string) {
  const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${supabaseKey}`,
    },
    body: JSON.stringify({ ...body, organizationId: orgId }),
  })

  const data = await response.json()
  if (!response.ok) throw new Error(data.error || `Failed to call ${functionName}`)
  return data
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const orgId = await getOrgId(req)
  if (!orgId) return res.status(401).json({ error: 'Unauthorized' })

  const path = req.url?.split('?')[0] || ''

  try {
    if (path.endsWith('/ai/generate-reminder') && req.method === 'POST') {
      const data = await proxyToSupabase('ai-generate-reminder', req.body, orgId)
      return res.json(data)
    }

    if (path.endsWith('/ai/classify-response') && req.method === 'POST') {
      const data = await proxyToSupabase('ai-classify-response', req.body, orgId)
      return res.json(data)
    }

    if (path.endsWith('/ai/generate-reply') && req.method === 'POST') {
      const data = await proxyToSupabase('ai-generate-reply', req.body, orgId)
      return res.json(data)
    }

    if (path.endsWith('/ai/messages') && req.method === 'GET') {
      const limit = parseInt(req.query.limit as string) || 50
      const type = req.query.type as string

      let query = supabase
        .from('ai_messages')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(limit)

      if (type) query = query.eq('type', type)

      const { data: messages } = await query
      return res.json({ messages: messages || [] })
    }

    if (path.match(/\/ai\/messages\/([^\/]+)$/) && req.method === 'PATCH') {
      const id = path.split('/').pop()
      const { data: message, error } = await supabase
        .from('ai_messages')
        .update({ ...req.body, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('organization_id', orgId)
        .select()
        .single()

      if (error) throw error
      return res.json({ message })
    }

    return res.status(404).json({ error: 'Not found' })
  } catch (error) {
    console.error('AI API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}