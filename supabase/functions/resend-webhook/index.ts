import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, resend-signature",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const webhookSecret = Deno.env.get("RESEND_WEBHOOK_SECRET")!

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Verify signature
    const signature = req.headers.get("resend-signature")
    const payload = await req.text()

    if (webhookSecret && signature) {
      const encoder = new TextEncoder()
      const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(webhookSecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["verify"]
      )
      const sigBytes = new Uint8Array(signature.match(/.{1,2}/g)!.map(byte => parseInt(byte, 16)))
      const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(payload))
      if (!valid) {
        return new Response("Invalid signature", { status: 400 })
      }
    }

    const event = JSON.parse(payload)
    console.log(`Resend webhook: ${event.type}`)

    // Idempotency
    const { data: existing } = await supabase
      .from("webhook_events")
      .select("id")
      .eq("source", "resend")
      .eq("event_id", event.data?.email_id || event.id)
      .single()

    if (existing) {
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    await supabase.from("webhook_events").insert({
      source: "resend",
      event_id: event.data?.email_id || event.id,
      event_type: event.type,
      payload: event,
    })

    // Update email log based on event
    if (event.data?.email_id) {
      const updates: any = {}

      switch (event.type) {
        case "email.sent":
          updates.status = "SENT"
          updates.sent_at = new Date().toISOString()
          break
        case "email.delivered":
          updates.status = "DELIVERED"
          updates.delivered_at = new Date().toISOString()
          break
        case "email.opened":
          updates.status = "OPENED"
          updates.opened_at = new Date().toISOString()
          break
        case "email.clicked":
          updates.status = "CLICKED"
          updates.clicked_at = new Date().toISOString()
          break
        case "email.bounced":
          updates.status = "BOUNCED"
          updates.bounced_at = new Date().toISOString()
          break
        case "email.complained":
          updates.status = "COMPLAINED"
          updates.complained_at = new Date().toISOString()
          break
        case "email.unsubscribed":
          updates.status = "UNSUBSCRIBED"
          updates.unsubscribed_at = new Date().toISOString()
          break
        case "email.failed":
          updates.status = "FAILED"
          updates.error_message = event.data?.last_event?.error || "Delivery failed"
          break
      }

      if (Object.keys(updates).length > 0) {
        await supabase
          .from("email_logs")
          .update(updates)
          .eq("resend_id", event.data.email_id)
      }
    }

    await supabase.from("webhook_events")
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq("source", "resend")
      .eq("event_id", event.data?.email_id || event.id)

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Resend webhook error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})