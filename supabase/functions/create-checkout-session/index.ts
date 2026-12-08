import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import Stripe from "https://esm.sh/stripe@14"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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
    const supabase = createClient(supabaseUrl, supabaseKey)

    const authHeader = req.headers.get("Authorization")!
    const token = authHeader.replace("Bearer ", "")
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const { tier, successUrl, cancelUrl, organizationId } = await req.json()

    if (!organizationId || !tier) {
      return new Response(JSON.stringify({ error: "organizationId and tier are required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Verify user has access to this organization
    const { data: membership } = await supabase
      .from("memberships")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", user.id)
      .single()

    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Get organization to find Stripe customer ID
    const { data: org } = await supabase
      .from("organizations")
      .select("stripe_customer_id, stripe_subscription_id, subscription_status")
      .eq("id", organizationId)
      .single()

    if (!org) {
      return new Response(JSON.stringify({ error: "Organization not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Define price IDs per tier
    const priceIds: Record<string, string> = {
      STARTER: Deno.env.get("STRIPE_STARTER_PRICE_ID")!,
      PROFESSIONAL: Deno.env.get("STRIPE_PROFESSIONAL_PRICE_ID")!,
      ENTERPRISE: Deno.env.get("STRIPE_ENTERPRISE_PRICE_ID")!,
    }

    const priceId = priceIds[tier]
    if (!priceId) {
      return new Response(JSON.stringify({ error: "Invalid tier" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Create or retrieve Stripe customer
    let customerId = org.stripe_customer_id

    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { organization_id: organizationId },
      })
      customerId = customer.id

      await supabase.from("organizations").update({
        stripe_customer_id: customerId,
      }).eq("id", organizationId)
    }

    // If there's an existing active subscription, redirect to billing portal instead
    if (org.stripe_subscription_id && ['ACTIVE', 'TRIALING'].includes(org.subscription_status || '')) {
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: cancelUrl,
      })
      return new Response(JSON.stringify({ url: session.url }), { headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        organization_id: organizationId,
        tier,
        type: 'subscription',
      },
      subscription_data: {
        metadata: {
          organization_id: organizationId,
          tier,
        },
      },
    })

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Create checkout session error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})