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

    const authHeader = req.headers.get("Authorization")!
    const token = authHeader.replace("Bearer ", "")
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const { client_message, classification, tone, invoice_id } = await req.json()

    if (!client_message) {
      return new Response(JSON.stringify({ error: "client_message is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    let invoice: any = null
    if (invoice_id) {
      const { data } = await supabase
        .from("invoices")
        .select(`
          *,
          client:clients!inner (id, name, email, company),
          organization:organizations!inner (id, name)
        `)
        .eq("id", invoice_id)
        .single()
      invoice = data
    }

    const replyTone = tone || "PROFESSIONAL"
    const prompt = buildReplyPrompt(client_message, classification, replyTone, invoice)
    const generatedText = await callOpenAI(openaiApiKey, prompt)

    // Save AI message
    const { data: aiMessage } = await supabase
      .from("ai_generated_messages")
      .insert({
        organization_id: invoice?.organization_id,
        invoice_id: invoice?.id,
        client_id: invoice?.client_id,
        type: "REPLY_SUGGESTION",
        prompt,
        generated_text: generatedText,
        tone: replyTone,
        status: "GENERATED",
        model: "gpt-4o-mini",
      })
      .select()
      .single()

    return new Response(JSON.stringify({
      message: generatedText,
      ai_message_id: aiMessage?.id,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("AI generate reply error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})

function buildReplyPrompt(
  clientMessage: string,
  classification: string,
  tone: string,
  invoice: any
): string {
  const toneInstructions = {
    FRIENDLY: "Write a warm, friendly reply. Be understanding and helpful.",
    PROFESSIONAL: "Write a professional, polite reply. Be clear and concise.",
    FIRM: "Write a firm but professional reply. Be direct about expectations.",
  }

  let context = `Client's message: "${clientMessage}"
Classification: ${classification}
Tone: ${tone}
${toneInstructions[tone as keyof typeof toneInstructions] || toneInstructions.PROFESSIONAL}`

  if (invoice) {
    context += `
Invoice: ${invoice.invoice_number}
Client: ${invoice.client.name}${invoice.client.company ? ` (${invoice.client.company})` : ""}
Amount: $${invoice.amount}
Due Date: ${new Date(invoice.due_date).toLocaleDateString()}
Business: ${invoice.organization.name}`
  }

  context += `

Write a suggested reply to the client. Keep it concise (under 150 words).
Address their specific concern based on the classification.
Include placeholders: {{clientName}}, {{businessName}}, {{invoiceNumber}}.`

  return context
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
        { role: "system", content: "You are a professional business communication assistant. Generate clear, effective email replies." },
        { role: "user", content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 400,
    }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`OpenAI API error: ${error}`)
  }

  const data = await response.json()
  return data.choices[0].message.content.trim()
}