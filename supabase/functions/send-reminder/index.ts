import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { Resend } from "https://esm.sh/resend@3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const resend = new Resend(Deno.env.get("RESEND_API_KEY")!)

interface ReminderJob {
  id: string
  invoice_id: string
  client_id: string
  rule_id: string
  scheduled_for: string
  attempts: number
}

interface Invoice {
  id: string
  invoice_number: string
  amount: number
  currency: string
  due_date: string
  client: { name: string; email: string; company?: string }
}

interface Client {
  id: string
  name: string
  email: string
  company?: string
}

interface ReminderRule {
  id: string
  tone: string
  template: string
  organization_id: string
}

interface Organization {
  id: string
  name: string
  email_sender_name: string
  email_sender_address: string
  reminder_tone: string
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const supabase = createClient(supabaseUrl, supabaseKey)

    const { job_id } = await req.json()

    // Get the job
    const { data: job, error: jobError } = await supabase
      .from("reminder_jobs")
      .select("*")
      .eq("id", job_id)
      .single()

    if (jobError || !job) throw new Error("Job not found")

    // Get invoice, client, rule, organization
    const [invoiceRes, clientRes, ruleRes, orgRes] = await Promise.all([
      supabase.from("invoices").select("*, client:clients(*)").eq("id", job.invoice_id).single(),
      supabase.from("clients").select("*").eq("id", job.client_id).single(),
      supabase.from("reminder_rules").select("*").eq("id", job.rule_id).single(),
      supabase.from("organizations").select("*").eq("id", job.organization_id).single(),
    ])

    const invoice = invoiceRes.data as Invoice
    const client = clientRes.data as Client
    const rule = ruleRes.data as ReminderRule
    const org = orgRes.data as Organization

    if (!invoice || !client || !rule || !org) throw new Error("Missing data")

    // Generate email content
    const subject = `Payment Reminder: Invoice ${invoice.invoice_number}`
    const html = generateEmailHtml(invoice, client, rule, org)

    // Send email
    const { data: emailData, error: emailError } = await resend.emails.send({
      from: `${org.email_sender_name || org.name} <${org.email_sender_address || "onboarding@resend.dev"}>`,
      to: [client.email],
      subject,
      html,
    })

    if (emailError) throw emailError

    // Update job status
    await supabase.from("reminder_jobs").update({
      status: "SENT",
      sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", job_id)

    // Log activity
    await supabase.from("activity_logs").insert({
      organization_id: job.organization_id,
      action: "reminder_sent",
      entity_type: "reminder_job",
      entity_id: job_id,
      metadata: { invoice_id: invoice.id, client_id: client.id, email_id: emailData?.id },
    })

    // Increment email usage
    await supabase.rpc("increment_usage", { org_id: job.organization_id, field: "emails_sent" })

    return new Response(JSON.stringify({ success: true, email_id: emailData?.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Send reminder error:", error)

    // Update job with error
    if (req.method === "POST") {
      const { job_id } = await req.json()
      await supabase.from("reminder_jobs").update({
        status: "FAILED",
        last_error: error.message,
        attempts: supabase.raw("attempts + 1"),
        updated_at: new Date().toISOString(),
      }).eq("id", job_id)
    }

    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})

function generateEmailHtml(invoice: Invoice, client: Client, rule: ReminderRule, org: Organization) {
  const toneStyles: Record<string, { greeting: string; closing: string }> = {
    FRIENDLY: { greeting: "Hi", closing: "Thanks!" },
    PROFESSIONAL: { greeting: "Dear", closing: "Best regards," },
    FIRM: { greeting: "Dear", closing: "Sincerely," },
    FINAL_NOTICE: { greeting: "Dear", closing: "Regards," },
  }

  const style = toneStyles[rule.tone] || toneStyles.PROFESSIONAL
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: invoice.currency }).format(invoice.amount)
  const dueDate = new Date(invoice.due_date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #1e3a5f 0%, #3b82f6 100%); padding: 30px; border-radius: 12px 12px 0 0;">
        <h1 style="color: white; margin: 0; font-size: 24px;">${org.name}</h1>
      </div>
      <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
        <p style="font-size: 16px;">${style.greeting} ${client.name},</p>

        <div style="background: white; border-radius: 8px; padding: 20px; margin: 20px 0; border-left: 4px solid #3b82f6;">
          <p style="margin: 0 0 12px 0; font-weight: 600; color: #1f2937;">Invoice ${invoice.invoice_number}</p>
          <p style="margin: 4px 0; color: #4b5563;">Amount: <strong>${amount}</strong></p>
          <p style="margin: 4px 0; color: #4b5563;">Due Date: <strong>${dueDate}</strong></p>
          <p style="margin: 4px 0; color: #4b5563;">Status: <span style="color: #ef4444; font-weight: 600;">Overdue</span></p>
        </div>

        <div style="white-space: pre-wrap; color: #374151;">${rule.template
          .replace(/\{\{client_name\}\}/g, client.name)
          .replace(/\{\{invoice_number\}\}/g, invoice.invoice_number)
          .replace(/\{\{amount\}\}/g, amount)
          .replace(/\{\{due_date\}\}/g, dueDate)
          .replace(/\{\{organization_name\}\}/g, org.name)}</div>

        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
          <p style="margin: 0;">${style.closing}</p>
          <p style="margin: 4px 0 0 0; font-weight: 600;">${org.name}</p>
          <p style="margin: 4px 0 0 0; color: #6b7280; font-size: 14px;">${org.email_sender_address || "billing@" + org.name.toLowerCase().replace(/\s+/g, "") + ".com"}</p>
        </div>
      </div>
      <p style="text-align: center; color: #9ca3af; font-size: 12px; margin-top: 20px;">
        This is an automated message from ${org.name}. Please do not reply directly to this email.
      </p>
    </body>
    </html>
  `
}