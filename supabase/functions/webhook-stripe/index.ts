import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import Stripe from "https://esm.sh/stripe@14"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, stripe-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2023-10-16",
  httpClient: Stripe.createFetchHttpClient(),
})

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!

    const supabase = createClient(supabaseUrl, supabaseKey)

    const payload = await req.text()
    const signature = req.headers.get("stripe-signature")!

    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(payload, signature, webhookSecret)
    } catch (err) {
      console.error("Webhook signature verification failed:", err)
      return new Response(JSON.stringify({ error: "Invalid signature" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    console.log(`Stripe webhook: ${event.type}`)

    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const subscription = event.data.object as Stripe.Subscription
        const orgId = subscription.metadata?.organization_id

        if (!orgId) {
          console.log("No organization_id in subscription metadata")
          break
        }

        const statusMap: Record<string, string> = {
          active: "ACTIVE",
          past_due: "PAST_DUE",
          canceled: "CANCELED",
          trialing: "TRIALING",
          incomplete: "INCOMPLETE",
        }

        await supabase.from("organizations").update({
          subscription_tier: subscription.items.data[0]?.price.lookup_key?.toUpperCase() || "STARTER",
          subscription_status: statusMap[subscription.status] || "INCOMPLETE",
          stripe_subscription_id: subscription.id,
          subscription_current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
          subscription_cancel_at_period_end: subscription.cancel_at_period_end,
          updated_at: new Date().toISOString(),
        }).eq("id", orgId)
        break
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription
        const orgId = subscription.metadata?.organization_id

        if (orgId) {
          await supabase.from("organizations").update({
            subscription_status: "CANCELED",
            stripe_subscription_id: null,
            subscription_current_period_end: null,
            updated_at: new Date().toISOString(),
          }).eq("id", orgId)
        }
        break
      }

      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice
        const orgId = invoice.subscription_details?.metadata?.organization_id ||
                       invoice.metadata?.organization_id

        if (!orgId) break

        // Record payment
        await supabase.from("payments").insert({
          organization_id: orgId,
          invoice_id: invoice.metadata?.paypilot_invoice_id,
          client_id: invoice.metadata?.paypilot_client_id,
          amount: invoice.amount_paid / 100,
          currency: invoice.currency.toUpperCase(),
          method: "STRIPE",
          status: "COMPLETED",
          reference: invoice.payment_intent,
          received_at: new Date().toISOString(),
          stripe_payment_intent_id: invoice.payment_intent,
        })

        // Update invoice outstanding
        if (invoice.metadata?.paypilot_invoice_id) {
          const { data: inv } = await supabase
            .from("invoices")
            .select("total_paid, outstanding, amount")
            .eq("id", invoice.metadata.paypilot_invoice_id)
            .single()

          if (inv) {
            const newPaid = (inv.total_paid || 0) + (invoice.amount_paid / 100)
            const newOutstanding = Math.max(0, (inv.amount || 0) - newPaid)
            const newStatus = newOutstanding <= 0 ? "PAID" : newPaid > 0 ? "PARTIALLY_PAID" : "SENT"

            await supabase.from("invoices").update({
              total_paid: newPaid,
              outstanding: newOutstanding,
              status: newStatus,
              updated_at: new Date().toISOString(),
            }).eq("id", invoice.metadata.paypilot_invoice_id)
          }
        }

        // Update client totals
        if (invoice.metadata?.paypilot_client_id) {
          await supabase.rpc("increment_client_totals", {
            client_id: invoice.metadata.paypilot_client_id,
            paid_amount: invoice.amount_paid / 100,
          })
        }
        break
      }

      case "customer.created": {
        const customer = event.data.object as Stripe.Customer
        const orgId = customer.metadata?.organization_id

        if (orgId) {
          await supabase.from("organizations").update({
            stripe_customer_id: customer.id,
            updated_at: new Date().toISOString(),
          }).eq("id", orgId)
        }
        break
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Stripe webhook error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})