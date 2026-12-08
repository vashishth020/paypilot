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

    const { organizationId, cancelAtPeriodEnd = true } = await req.json()

    if (!organizationId) {
      return new Response(JSON.stringify({ error: "organizationId is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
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

    // Get organization to find Stripe subscription ID
    const { data: org } = await supabase
      .from("organizations")
      .select("stripe_subscription_id, stripe_customer_id, subscription_status")
      .eq("id", organizationId)
      .single()

    if (!org) {
      return new Response(JSON.stringify({ error: "Organization not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    if (!org.stripe_subscription_id) {
      return new Response(JSON.stringify({ error: "No active subscription found" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    if (cancelAtPeriodEnd) {
      // Cancel at period end
      await stripe.subscriptions.update(org.stripe_subscription_id, {
        cancel_at_period_end: true,
      })

      await supabase.from("organizations").update({
        subscription_cancel_at_period_end: true,
        updated_at: new Date().toISOString(),
      }).eq("id", organizationId)

      // Log activity
      await supabase.from("activity_logs").insert({
        organization_id: organizationId,
        user_id: user.id,
        action: "subscription_cancel_scheduled",
        entity_type: "organization",
        entity_id: organizationId,
        metadata: { stripe_subscription_id: org.stripe_subscription_id },
      })

      return new Response(JSON.stringify({ success: true, message: "Subscription will be cancelled at period end" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    } else {
      // Cancel immediately
      await stripe.subscriptions.cancel(org.stripe_subscription_id)

      await supabase.from("organizations").update({
        subscription_status: "CANCELED",
        stripe_subscription_id: null,
        subscription_current_period_end: null,
        subscription_cancel_at_period_end: false,
        updated_at: new Date().toISOString(),
      }).eq("id", organizationId)

      // Log activity
      await supabase.from("activity_logs").insert({
        organization_id: organizationId,
        user_id: user.id,
        action: "subscription_cancelled",
        entity_type: "organization",
        entity_id: organizationId,
        metadata: { stripe_subscription_id: org.stripe_subscription_id },
      })

      return new Response(JSON.stringify({ success: true, message: "Subscription cancelled immediately" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }
  } catch (error) {
    console.error("Cancel subscription error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})