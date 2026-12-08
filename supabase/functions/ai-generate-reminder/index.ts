import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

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
    const openaiApiKey = Deno.env.get("OPENAI_API_KEY")!

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Get auth user from JWT
    const authHeader = req.headers.get("Authorization")!
    const token = authHeader.replace("Bearer ", "")
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const { invoice_id, tone, custom_instructions } = await req.json()

    if (!invoice_id) {
      return new Response(JSON.stringify({ error: "invoice_id is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Get invoice with client and organization
    const { data: invoice, error: invoiceError } = await supabase
      .from("invoices")
      .select(`
        *,
        client:clients!inner (id, name, email, company, currency),
        organization:organizations!inner (id, name, currency, reminder_tone)
      `)
      .eq("id", invoice_id)
      .single()

    if (invoiceError || !invoice) {
      return new Response(JSON.stringify({ error: "Invoice not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Check user has access to this organization
    const { data: membership } = await supabase
      .from("memberships")
      .select("role")
      .eq("organization_id", invoice.organization_id)
      .eq("user_id", user.id)
      .single()

    if (!membership) {
      return new Response(JSON.stringify({ error: "Access denied" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const reminderTone = tone || invoice.organization.reminder_tone || "PROFESSIONAL"

    // Generate reminder using OpenAI
    const prompt = buildReminderPrompt(invoice, reminderTone, custom_instructions)
    const generatedText = await callOpenAI(openaiApiKey, prompt)

    // Save AI message
    const { data: aiMessage, error: aiError } = await supabase
      .from("ai_generated_messages")
      .insert({
        organization_id: invoice.organization_id,
        invoice_id: invoice.id,
        client_id: invoice.client_id,
        type: "REMINDER",
        prompt,
        generated_text: generatedText,
        tone: reminderTone,
        status: "GENERATED",
        model: "gpt-4o-mini",
      })
      .select()
      .single()

    if (aiError) throw aiError

    return new Response(JSON.stringify({
      message: generatedText,
      ai_message_id: aiMessage.id,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("AI generate reminder error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})

function buildReminderPrompt(invoice: any, tone: string, customInstructions?: string): string {
  const client = invoice.client
  const org = invoice.organization
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: invoice.currency || org.currency,
  }).format(invoice.amount)

  const dueDate = new Date(invoice.due_date).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric"
  })

  const daysOverdue = Math.max(0, Math.ceil(
    (new Date().getTime() - new Date(invoice.due_date).getTime()) / (1000 * 60 * 60 * 24)
  ))

  const toneInstructions = {
    FRIENDLY: "Write a warm, friendly reminder. Be understanding and helpful. Use a conversational tone.",
    PROFESSIONAL: "Write a professional, polite reminder. Be clear and concise. Maintain business etiquette.",
    FIRM: "Write a firm but professional reminder. Clearly state the overdue status and request immediate action.",
    FINAL_NOTICE: "Write a final notice reminder. Be direct about consequences of non-payment. Create urgency.",
  }

  return `You are an AI assistant helping a business send payment reminders.

Invoice Details:
- Invoice Number: ${invoice.invoice_number}
- Client: ${client.name}${client.company ? ` (${client.company})` : ""}
- Amount Due: ${amount}
- Due Date: ${dueDate}
- Days Overdue: ${daysOverdue}
- Business Name: ${org.name}

Tone: ${tone}
${toneInstructions[tone as keyof typeof toneInstructions] || toneInstructions.PROFESSIONAL}

${customInstructions ? `Custom Instructions: ${customInstructions}` : ""}

Write a payment reminder email. Use placeholders for dynamic content:
- {{clientName}} for client name
- {{invoiceNumber}} for invoice number
- {{amount}} for amount due
- {{dueDate}} for due date
- {{daysOverdue}} for days overdue
- {{businessName}} for business name
- {{paymentInstructions}} for payment instructions

Keep it concise (under 200 words). Include a clear call to action.`
}

async function callOpenAI(apiKey: string, prompt: string): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "You are a professional payment reminder writer. Generate clear, effective reminder emails." },
        { role: "user", content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 500,
    }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`OpenAI API error: ${error}`)
  }

  const data = await response.json()
  return data.choices[0].message.content.trim()
}