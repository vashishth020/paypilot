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

    const { client_message } = await req.json()

    if (!client_message) {
      return new Response(JSON.stringify({ error: "client_message is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const classification = await classifyResponse(openaiApiKey, client_message)

    // Save AI message
    const { data: aiMessage } = await supabase
      .from("ai_generated_messages")
      .insert({
        organization_id: null, // Will be set when linked to invoice
        type: "REPLY_SUGGESTION",
        prompt: `Classify: ${client_message}`,
        generated_text: classification,
        status: "GENERATED",
        model: "gpt-4o-mini",
      })
      .select()
      .single()

    return new Response(JSON.stringify({
      classification,
      ai_message_id: aiMessage?.id,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("AI classify response error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})

async function classifyResponse(apiKey: string, clientMessage: string): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: `You are an AI assistant that classifies client responses to payment reminders.

Classify the client's message into ONE of these categories:
- PAYMENT_PROMISED: Client explicitly states they will pay, gives a date, or mentions payment is in process
- PAYMENT_DISPUTE: Client disputes the invoice, claims they already paid, or says amount is wrong
- EXTENSION_REQUEST: Client asks for more time, payment plan, or extended due date
- INVOICE_CLARIFICATION: Client asks for details, breakdown, copy of invoice, or clarification
- NO_COMMITMENT: Client acknowledges but doesn't commit to payment, vague response, or auto-reply

Respond with ONLY the classification category name.`
        },
        { role: "user", content: clientMessage },
      ],
      temperature: 0.3,
      max_tokens: 50,
    }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`OpenAI API error: ${error}`)
  }

  const data = await response.json()
  return data.choices[0].message.content.trim()
}