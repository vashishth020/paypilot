import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import Stripe from "https://esm.sh/stripe@14"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, stripe-signature",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY")!
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    const stripe = new Stripe(stripeSecretKey, { apiVersion: "2023-10-16" })

    const payload = await req.text()
    const signature = req.headers.get("stripe-signature")!

    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(payload, signature, webhookSecret)
    } catch (err) {
      console.error("Webhook signature verification failed:", err)
      return new Response("Webhook signature verification failed", { status: 400 })
    }

    // Idempotency: check if already processed
    const { data: existing } = await supabase
      .from("webhook_events")
      .select("id")
      .eq("source", "stripe")
      .eq("event_id", event.id)
      .single()

    if (existing) {
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    // Store webhook event
    await supabase.from("webhook_events").insert({
      source: "stripe",
      event_id: event.id,
      event_type: event.type,
      payload: event.data.object as any,
    })

    console.log(`Stripe webhook: ${event.type}`)

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session
        await handleCheckoutCompleted(supabase, stripe, session)
        break
      }

      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice
        await handleInvoicePaymentSucceeded(supabase, invoice)
        break
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice
        await handleInvoicePaymentFailed(supabase, invoice)
        break
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const subscription = event.data.object as Stripe.Subscription
        await handleSubscriptionChange(supabase, subscription)
        break
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription
        await handleSubscriptionDeleted(supabase, subscription)
        break
      }

      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent
        await handlePaymentIntentSucceeded(supabase, paymentIntent)
        break
      }

      default:
        console.log(`Unhandled event type: ${event.type}`)
    }

    // Mark as processed
    await supabase.from("webhook_events")
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq("source", "stripe")
      .eq("event_id", event.id)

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

async function handleCheckoutCompleted(
  supabase: any,
  stripe: Stripe,
  session: Stripe.Checkout.Session
) {
  const { client_reference_id, metadata, payment_intent, subscription, customer, amount_total, currency } = session

  if (metadata?.type === "subscription") {
    // Subscription checkout
    const orgId = metadata.organization_id
    if (orgId && subscription) {
      const sub = await stripe.subscriptions.retrieve(subscription as string)
      await supabase.from("subscriptions").upsert({
        organization_id: orgId,
        stripe_subscription_id: sub.id,
        stripe_customer_id: customer as string,
        status: mapStripeStatus(sub.status),
        tier: metadata.tier as any,
        current_period_start: new Date(sub.current_period_start * 1000).toISOString(),
        current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
        trial_start: sub.trial_start ? new Date(sub.trial_start * 1000).toISOString() : null,
        trial_end: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
        cancel_at_period_end: sub.cancel_at_period_end,
        quantity: sub.quantity || 1,
        metadata: sub.metadata as any,
      }, { onConflict: "organization_id" })

      // Update organization
      await supabase.from("organizations").update({
        stripe_customer_id: customer as string,
        stripe_subscription_id: sub.id,
        subscription_tier: metadata.tier as any,
        subscription_status: mapStripeStatus(sub.status),
      }).eq("id", orgId)
    }
  } else if (metadata?.type === "invoice_payment") {
    // Invoice payment checkout
    const invoiceId = metadata.invoice_id
    const orgId = metadata.organization_id

    if (invoiceId && payment_intent) {
      const pi = await stripe.paymentIntents.retrieve(payment_intent as string)
      await supabase.from("payments").upsert({
        organization_id: orgId,
        invoice_id: invoiceId,
        client_id: metadata.client_id,
        amount: (amount_total || 0) / 100,
        currency: currency?.toUpperCase() || "USD",
        method: "STRIPE",
        status: "COMPLETED",
        reference: pi.id,
        stripe_payment_intent_id: pi.id,
        stripe_checkout_session_id: session.id,
        received_at: new Date().toISOString(),
      }, { onConflict: "stripe_checkout_session_id" })

      // Update invoice status
      await updateInvoiceStatus(supabase, invoiceId)
    }
  }
}

async function handleInvoicePaymentSucceeded(supabase: any, invoice: Stripe.Invoice) {
  // Handle Stripe invoice payment (for subscriptions)
  const subscriptionId = invoice.subscription
  if (subscriptionId) {
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("*")
      .eq("stripe_subscription_id", subscriptionId)
      .single()

    if (sub) {
      await supabase.from("subscriptions").update({
        status: "ACTIVE",
        current_period_start: new Date(invoice.period_start * 1000).toISOString(),
        current_period_end: new Date(invoice.period_end * 1000).toISOString(),
      }).eq("id", sub.id)
    }
  }
}

async function handleInvoicePaymentFailed(supabase: any, invoice: Stripe.Invoice) {
  const subscriptionId = invoice.subscription
  if (subscriptionId) {
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("*")
      .eq("stripe_subscription_id", subscriptionId)
      .single()

    if (sub) {
      await supabase.from("subscriptions").update({
        status: "PAST_DUE",
      }).eq("id", sub.id)
    }
  }
}

async function handleSubscriptionChange(supabase: any, subscription: Stripe.Subscription) {
  const { data: existing } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("stripe_subscription_id", subscription.id)
    .single()

  if (existing) {
    await supabase.from("subscriptions").update({
      status: mapStripeStatus(subscription.status),
      current_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
      current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
      trial_start: subscription.trial_start ? new Date(subscription.trial_start * 1000).toISOString() : null,
      trial_end: subscription.trial_end ? new Date(subscription.trial_end * 1000).toISOString() : null,
      cancel_at_period_end: subscription.cancel_at_period_end,
      canceled_at: subscription.canceled_at ? new Date(subscription.canceled_at * 1000).toISOString() : null,
      quantity: subscription.quantity || 1,
      metadata: subscription.metadata as any,
    }).eq("id", existing.id)

    // Update organization
    await supabase.from("organizations").update({
      subscription_status: mapStripeStatus(subscription.status),
    }).eq("id", existing.organization_id)
  }
}

async function handleSubscriptionDeleted(supabase: any, subscription: Stripe.Subscription) {
  const { data: existing } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("stripe_subscription_id", subscription.id)
    .single()

  if (existing) {
    await supabase.from("subscriptions").update({
      status: "CANCELLED",
      canceled_at: new Date().toISOString(),
    }).eq("id", existing.id)

    // Downgrade organization to starter
    await supabase.from("organizations").update({
      subscription_tier: "STARTER",
      subscription_status: "CANCELLED",
      stripe_subscription_id: null,
    }).eq("id", existing.organization_id)
  }
}

async function handlePaymentIntentSucceeded(supabase: any, paymentIntent: Stripe.PaymentIntent) {
  // For direct payment intents (not through checkout)
  if (paymentIntent.metadata?.invoice_id) {
    await supabase.from("payments").upsert({
      organization_id: paymentIntent.metadata.organization_id,
      invoice_id: paymentIntent.metadata.invoice_id,
      client_id: paymentIntent.metadata.client_id,
      amount: paymentIntent.amount / 100,
      currency: paymentIntent.currency.toUpperCase(),
      method: "STRIPE",
      status: "COMPLETED",
      reference: paymentIntent.id,
      stripe_payment_intent_id: paymentIntent.id,
      received_at: new Date().toISOString(),
    }, { onConflict: "stripe_payment_intent_id" })

    await updateInvoiceStatus(supabase, paymentIntent.metadata.invoice_id)
  }
}

async function updateInvoiceStatus(supabase: any, invoiceId: string) {
  // Calculate total paid
  const { data: payments } = await supabase
    .from("payments")
    .select("amount")
    .eq("invoice_id", invoiceId)
    .eq("status", "COMPLETED")

  const totalPaid = payments?.reduce((sum: number, p: any) => sum + Number(p.amount), 0) || 0

  const { data: invoice } = await supabase
    .from("invoices")
    .select("amount")
    .eq("id", invoiceId)
    .single()

  if (invoice) {
    const newStatus = totalPaid >= Number(invoice.amount) ? "PAID" :
      totalPaid > 0 ? "PARTIALLY_PAID" : "SENT"

    await supabase.from("invoices").update({
      status: newStatus,
      paid_at: newStatus === "PAID" ? new Date().toISOString() : null,
    }).eq("id", invoiceId)
  }
}

function mapStripeStatus(status: string): string {
  switch (status) {
    case "active": return "ACTIVE"
    case "trialing": return "TRIAL"
    case "past_due": return "PAST_DUE"
    case "canceled": return "CANCELLED"
    case "incomplete":
    case "incomplete_expired":
    case "unpaid": return "PAST_DUE"
    default: return "ACTIVE"
  }
}