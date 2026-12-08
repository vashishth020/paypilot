import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { Resend } from "https://esm.sh/resend@3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const resendApiKey = Deno.env.get("RESEND_API_KEY")!
    const openaiApiKey = Deno.env.get("OPENAI_API_KEY")!

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    const resend = new Resend(resendApiKey)

    const now = new Date()
    const nowISO = now.toISOString()

    console.log(`Reminder scheduler running at ${nowISO}`)

    // 1. Process pending reminder jobs that are due
    const { data: dueJobs, error: jobsError } = await supabase
      .from("reminder_jobs")
      .select(`
        *,
        invoice:invoices!inner (
          id, invoice_number, amount, currency, due_date, status, client_id,
          client:clients!inner (id, name, email, company)
        ),
        rule:reminder_rules!inner (id, name, tone, template, send_time, business_days_only)
      `)
      .eq("status", "PENDING")
      .lte("scheduled_for", nowISO)
      .lt("attempts", 3)

    if (jobsError) throw jobsError

    console.log(`Found ${dueJobs?.length || 0} due reminder jobs`)

    for (const job of dueJobs || []) {
      await processReminderJob(supabase, resend, openaiApiKey, job)
    }

    // 2. Schedule new reminder jobs for recently sent invoices
    await scheduleNewReminderJobs(supabase, now)

    return new Response(JSON.stringify({
      processed: dueJobs?.length || 0,
      scheduled: 0, // Would track from scheduleNewReminderJobs
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Reminder scheduler error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})

async function processReminderJob(
  supabase: any,
  resend: Resend,
  openaiApiKey: string,
  job: any
) {
  const { id, invoice, rule, idempotency_key, attempts } = job

  // Check if already sent (idempotency)
  const { data: existing } = await supabase
    .from("email_logs")
    .select("id")
    .eq("metadata->>idempotency_key", idempotency_key)
    .single()

  if (existing) {
    await supabase.from("reminder_jobs")
      .update({ status: "SKIPPED", sent_at: new Date().toISOString() })
      .eq("id", id)
    return
  }

  // Update job status to processing
  await supabase.from("reminder_jobs")
    .update({ status: "PROCESSING", last_attempt_at: new Date().toISOString(), attempts: attempts + 1 })
    .eq("id", id)

  try {
    const client = invoice.client
    const template = rule.template

    // Replace placeholders
    const message = template
      .replace(/{{clientName}}/g, client.name)
      .replace(/{{company}}/g, client.company || "")
      .replace(/{{invoiceNumber}}/g, invoice.invoice_number)
      .replace(/{{amount}}/g, formatCurrency(invoice.amount, invoice.currency))
      .replace(/{{dueDate}}/g, formatDate(invoice.due_date))
      .replace(/{{daysOverdue}}/g, calculateDaysOverdue(invoice.due_date).toString())
      .replace(/{{businessName}}/g, "") // Would get from organization
      .replace(/{{paymentInstructions}}/g, "Please remit payment via the link below.")

    // Send email
    const { data, error } = await resend.emails.send({
      from: "PayPilot <billing@paypilot.app>",
      to: [client.email],
      subject: `Payment Reminder: Invoice ${invoice.invoice_number}`,
      html: `<p>${message.replace(/\n/g, "<br>")}</p>`,
    })

    if (error) throw error

    // Log email
    await supabase.from("email_logs").insert({
      organization_id: invoice.organization_id,
      to_email: client.email,
      from_email: "billing@paypilot.app",
      subject: `Payment Reminder: Invoice ${invoice.invoice_number}`,
      template: rule.name,
      status: "SENT",
      resend_id: data?.id,
      metadata: { idempotency_key, reminder_job_id: id, invoice_id: invoice.id, client_id: client.id },
    })

    // Update job
    await supabase.from("reminder_jobs")
      .update({ status: "SENT", sent_at: new Date().toISOString() })
      .eq("id", id)

    // Log activity
    await supabase.from("activity_logs").insert({
      organization_id: invoice.organization_id,
      action: "reminder_sent",
      entity_type: "reminder_job",
      entity_id: id,
      metadata: { invoice_id: invoice.id, client_id: client.id, tone: rule.tone },
    })

    console.log(`Sent reminder for invoice ${invoice.invoice_number} to ${client.email}`)
  } catch (error) {
    console.error(`Failed to send reminder for job ${id}:`, error)

    await supabase.from("reminder_jobs")
      .update({
        status: attempts >= 2 ? "FAILED" : "PENDING",
        error_message: error.message,
      })
      .eq("id", id)

    // Log failed email
    await supabase.from("email_logs").insert({
      organization_id: invoice.organization_id,
      to_email: invoice.client.email,
      from_email: "billing@paypilot.app",
      subject: `Payment Reminder: Invoice ${invoice.invoice_number}`,
      template: rule.name,
      status: "FAILED",
      error_message: error.message,
      metadata: { idempotency_key, reminder_job_id: id, invoice_id: invoice.id },
    })
  }
}

async function scheduleNewReminderJobs(supabase: any, now: Date) {
  // Get active reminder rules
  const { data: rules } = await supabase
    .from("reminder_rules")
    .select("*, organization:organizations!inner (id, timezone)")
    .eq("is_active", true)

  if (!rules || rules.length === 0) return

  // Get recently sent invoices that don't have reminder jobs yet
  const { data: invoices } = await supabase
    .from("invoices")
    .select("*, client:clients!inner (id, email)")
    .eq("status", "SENT")
    .gte("sent_at", new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()) // Last 24 hours

  if (!invoices || invoices.length === 0) return

  for (const invoice of invootes) {
    for (const rule of rules) {
      const scheduledFor = calculateScheduledDate(
        invoice.due_date,
        rule.trigger_type,
        rule.trigger_value,
        rule.send_time,
        rule.business_days_only,
        rule.organization.timezone || "UTC"
      )

      // Only schedule if in the future
      if (new Date(scheduledFor) > now) {
        const idempotencyKey = `reminder_${invoice.id}_${rule.id}_${scheduledFor}`

        // Check if already exists
        const { data: existing } = await supabase
          .from("reminder_jobs")
          .select("id")
          .eq("idempotency_key", idempotencyKey)
          .single()

        if (!existing) {
          await supabase.from("reminder_jobs").insert({
            organization_id: invoice.organization_id,
            invoice_id: invoice.id,
            rule_id: rule.id,
            scheduled_for: scheduledFor,
            status: "PENDING",
            idempotency_key: idempotencyKey,
          })
        }
      }
    }
  }
}

function calculateScheduledDate(
  dueDate: string,
  triggerType: string,
  triggerValue: number,
  sendTime: string,
  businessDaysOnly: boolean,
  timezone: string
): string {
  const due = new Date(dueDate)
  let scheduled = new Date(due)

  switch (triggerType) {
    case "BEFORE_DUE":
      scheduled.setDate(due.getDate() - triggerValue)
      break
    case "ON_DUE":
      scheduled = new Date(due)
      break
    case "AFTER_DUE":
      scheduled.setDate(due.getDate() + triggerValue)
      break
  }

  // Apply business days only
  if (businessDaysOnly) {
    scheduled = adjustToBusinessDay(scheduled)
  }

  // Set time
  const [hours, minutes] = sendTime.split(":").map(Number)
  scheduled.setHours(hours, minutes, 0, 0)

  // Convert to UTC
  return scheduled.toISOString()
}

function adjustToBusinessDay(date: Date): Date {
  const day = date.getDay()
  if (day === 0) { // Sunday
    date.setDate(date.getDate() + 1)
  } else if (day === 6) { // Saturday
    date.setDate(date.getDate() + 2)
  }
  return date
}

function calculateDaysOverdue(dueDate: string): number {
  const due = new Date(dueDate)
  const now = new Date()
  const diffTime = now.getTime() - due.getTime()
  return Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)))
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric"
  })
}

function formatCurrency(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency,
    minimumFractionDigits: 2,
  }).format(amount)
}