import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const openaiApiKey = Deno.env.get("OPENAI_API_KEY")!
    const supabase = createClient(supabaseUrl, supabaseKey)

    const authHeader = req.headers.get("Authorization")!
    const token = authHeader.replace("Bearer ", "")
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const { organizationId, type, prompt, invoiceId, clientId, tone, model = "gpt-4o-mini", maxTokens = 500, temperature = 0.7 } = await req.json()

    if (!organizationId || !type || !prompt) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Verify user has access to this organization
    const { data: membership } = await supabase
      .from("memberships")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", user.id)
      .single()

    if (!membership || !['owner', 'admin', 'member'].includes(membership.role)) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Check usage limits
    const { data: usage } = await supabase
      .from("subscription_usage")
      .select("ai_messages_count")
      .eq("organization_id", organizationId)
      .gte("period_start", new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0])
      .single()

    const { data: limits } = await supabase
      .from("organizations")
      .select("subscription_tier")
      .eq("id", organizationId)
      .single()

    const tierLimits: Record<string, number> = {
      STARTER: 10,
      PROFESSIONAL: 100,
      ENTERPRISE: -1, // unlimited
    }

    const limit = tierLimits[limits?.subscription_tier || 'STARTER'] || 10
    if (limit !== -1 && (usage?.ai_messages_count || 0) >= limit) {
      return new Response(JSON.stringify({ error: "AI message limit reached for this period" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Generate AI response
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: getSystemPrompt(type, tone) },
          { role: "user", content: prompt },
        ],
        temperature,
        max_tokens: maxTokens,
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`OpenAI API error: ${error}`)
    }

    const data = await response.json()
    const generatedText = data.choices[0].message.content.trim()
    const tokensUsed = data.usage?.total_tokens

    // Save AI message
    const { data: aiMessage, error: aiError } = await supabase
      .from("ai_messages")
      .insert({
        organization_id: organizationId,
        type: type as any,
        invoice_id: invoiceId,
        client_id: clientId,
        prompt,
        generated_text: generatedText,
        tone: tone as any,
        status: "GENERATED",
        tokens_used: tokensUsed,
        model,
        created_by: user.id,
      })
      .select()
      .single()

    if (aiError) throw aiError

    // Increment usage
    await supabase.rpc("increment_usage", { org_id: organizationId, field: "ai_messages_count" })

    // Log activity
    await supabase.from("activity_logs").insert({
      organization_id: organizationId,
      user_id: user.id,
      action: "ai_generated",
      entity_type: "ai_message",
      entity_id: aiMessage.id,
      metadata: { type, invoice_id: invoiceId, client_id: clientId, tokens_used: tokensUsed },
    })

    return new Response(JSON.stringify({ success: true, ai_message: aiMessage, generated_text: generatedText }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("AI generate error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})

function getSystemPrompt(type: string, tone?: string): string {
  const toneInstruction = tone ? `Use a ${tone.toLowerCase()} tone.` : ""

  switch (type) {
    case "REMINDER":
      return `You are an AI assistant that writes professional payment reminder emails. ${toneInstruction}
The email should be clear, polite, and include:
- Invoice number and amount
- Due date
- Payment instructions or link
- Professional closing

Keep it concise and actionable.`
    case "REPLY":
      return `You are an AI assistant that drafts replies to client messages about invoices. ${toneInstruction}
The reply should be professional, empathetic, and address the client's specific concern.
Reference the invoice number if mentioned.`
    case "INVOICE_DESCRIPTION":
      return `You are an AI assistant that writes clear, professional invoice line item descriptions. ${toneInstruction}
Given a brief description, expand it into a professional service/product description suitable for an invoice.`
    case "EMAIL_FOLLOWUP":
      return `You are an AI assistant that writes follow-up emails for unpaid invoices. ${toneInstruction}
The email should be firm but professional, referencing previous communication.`
    default:
      return `You are a helpful AI assistant for invoice and payment management. ${toneInstruction}`
  }
}