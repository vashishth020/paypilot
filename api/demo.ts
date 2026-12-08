import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.VITE_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const authHeader = req.headers.authorization
    let userId: string | null = null

    if (authHeader) {
      const token = authHeader.replace('Bearer ', '')
      const { data: { user }, error } = await supabase.auth.getUser(token)
      if (!error && user) userId = user.id
    }

    // If no user, create a demo organization and user
    if (!userId) {
      // Create demo organization
      const demoOrg = {
        clerk_org_id: `demo_${Date.now()}`,
        name: 'Demo Company',
        slug: `demo-${Date.now()}`,
        country: 'US',
        currency: 'USD',
        timezone: 'UTC',
        business_type: 'FREELANCER',
        reminder_tone: 'PROFESSIONAL',
        subscription_tier: 'PROFESSIONAL',
        subscription_status: 'TRIALING',
      }

      const { data: org, error: orgError } = await supabase
        .from('organizations')
        .insert(demoOrg)
        .select()
        .single()

      if (orgError) throw orgError

      // Create demo user
      const demoUser = {
        clerk_user_id: `demo_user_${Date.now()}`,
        email: `demo+${Date.now()}@paypilot.app`,
        first_name: 'Demo',
        last_name: 'User',
        email_verified: true,
      }

      const { data: user, error: userError } = await supabase
        .from('users')
        .insert(demoUser)
        .select()
        .single()

      if (userError) throw userError

      // Create membership
      await supabase.from('memberships').insert({
        organization_id: org.id,
        user_id: user.id,
        role: 'owner',
      })

      // Create sample clients
      const clients = [
        { name: 'Acme Corp', company: 'Acme Corporation', email: 'billing@acme.com', currency: 'USD' },
        { name: 'TechStart Inc', company: 'TechStart Inc', email: 'accounts@techstart.io', currency: 'USD' },
        { name: 'Design Studio', company: 'Creative Design Studio', email: 'finance@designstudio.co', currency: 'USD' },
      ]

      const createdClients = []
      for (const client of clients) {
        const { data: c } = await supabase.from('clients').insert({
          ...client,
          organization_id: org.id,
        }).select().single()
        if (c) createdClients.push(c)
      }

      // Create sample invoices
      const invoices = [
        { client_id: createdClients[0]?.id, invoice_number: 'INV-00001', status: 'PAID', issue_date: '2024-01-15', due_date: '2024-02-14', currency: 'USD', amount: 5000, outstanding: 0, total_paid: 5000 },
        { client_id: createdClients[1]?.id, invoice_number: 'INV-00002', status: 'OVERDUE', issue_date: '2024-02-01', due_date: '2024-03-02', currency: 'USD', amount: 7500, outstanding: 7500, total_paid: 0 },
        { client_id: createdClients[2]?.id, invoice_number: 'INV-00003', status: 'SENT', issue_date: '2024-02-15', due_date: '2024-03-16', currency: 'USD', amount: 3200, outstanding: 3200, total_paid: 0 },
        { client_id: createdClients[0]?.id, invoice_number: 'INV-00004', status: 'PARTIALLY_PAID', issue_date: '2024-02-20', due_date: '2024-03-21', currency: 'USD', amount: 4500, outstanding: 2000, total_paid: 2500 },
        { client_id: createdClients[1]?.id, invoice_number: 'INV-00005', status: 'DRAFT', issue_date: '2024-03-01', due_date: '2024-03-31', currency: 'USD', amount: 6000, outstanding: 6000, total_paid: 0 },
      ]

      for (const invoice of invoices) {
        await supabase.from('invoices').insert({
          ...invoice,
          organization_id: org.id,
          payment_terms: 30,
        })
      }

      // Create sample reminder rules
      await supabase.from('reminder_rules').insert([
        {
          organization_id: org.id,
          name: '7 Days Before Due',
          trigger_type: 'BEFORE_DUE',
          trigger_value: 7,
          tone: 'FRIENDLY',
          template: 'Hi {{clientName}},\n\nThis is a friendly reminder that invoice {{invoiceNumber}} for {{amount}} is due on {{dueDate}}.\n\nPlease let us know if you have any questions.\n\nBest regards,\n{{businessName}}',
          is_active: true,
          send_time: '09:00:00',
          business_days_only: true,
        },
        {
          organization_id: org.id,
          name: 'On Due Date',
          trigger_type: 'ON_DUE',
          trigger_value: 0,
          tone: 'PROFESSIONAL',
          template: 'Dear {{clientName}},\n\nInvoice {{invoiceNumber}} for {{amount}} is due today.\n\nPlease process payment at your earliest convenience.\n\nThank you,\n{{businessName}}',
          is_active: true,
          send_time: '09:00:00',
          business_days_only: true,
        },
        {
          organization_id: org.id,
          name: '7 Days Overdue',
          trigger_type: 'AFTER_DUE',
          trigger_value: 7,
          tone: 'FIRM',
          template: 'Dear {{clientName}},\n\nInvoice {{invoiceNumber}} for {{amount}} is now {{daysOverdue}} days overdue.\n\nPlease remit payment immediately to avoid further action.\n\nSincerely,\n{{businessName}}',
          is_active: true,
          send_time: '09:00:00',
          business_days_only: true,
        },
      ])

      return res.json({
        email: demoUser.email,
        password: 'demo-password',
        organizationId: org.id,
      })
    }

    // If user exists, create demo data in their organization
    // (This would require getting their org from membership)
    return res.status(400).json({ error: 'Demo creation only for unauthenticated users' })
  } catch (error) {
    console.error('Demo API error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Server error' })
  }
}