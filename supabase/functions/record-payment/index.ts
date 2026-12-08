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
    const supabase = createClient(supabaseUrl, supabaseKey)

    const authHeader = req.headers.get("Authorization")!
    const token = authHeader.replace("Bearer ", "")
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const { organizationId, invoiceId, clientId, amount, currency, method, reference, notes, receivedAt } = await req.json()

    if (!organizationId || !invoiceId || !clientId || !amount || !currency || !method) {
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

    // Verify invoice belongs to organization
    const { data: invoice } = await supabase
      .from("invoices")
      .select("*, client:clients(*)")
      .eq("id", invoiceId)
      .eq("organization_id", organizationId)
      .single()

    if (!invoice) {
      return new Response(JSON.stringify({ error: "Invoice not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Create payment record
    const { data: payment, error: paymentError } = await supabase
      .from("payments")
      .insert({
        organization_id: organizationId,
        invoice_id: invoiceId,
        client_id: clientId,
        amount,
        currency,
        method,
        status: "COMPLETED",
        reference,
        notes,
        received_at: receivedAt || new Date().toISOString(),
      })
      .select()
      .single()

    if (paymentError) throw paymentError

    // Update invoice totals
    const newTotalPaid = (invoice.total_paid || 0) + amount
    const newOutstanding = Math.max(0, (invoice.amount || 0) - newTotalPaid)
    let newStatus = invoice.status

    if (newOutstanding <= 0) {
      newStatus = "PAID"
    } else if (newTotalPaid > 0) {
      newStatus = "PARTIALLY_PAID"
    }

    await supabase.from("invoices").update({
      total_paid: newTotalPaid,
      outstanding: newOutstanding,
      status: newStatus,
      updated_at: new Date().toISOString(),
    }).eq("id", invoiceId)

    // Update client totals
    await supabase.rpc("increment_client_totals", {
      client_id: clientId,
      paid_amount: amount,
    })

    // Log activity
    await supabase.from("activity_logs").insert({
      organization_id: organizationId,
      user_id: user.id,
      action: "payment_recorded",
      entity_type: "payment",
      entity_id: payment.id,
      metadata: { invoice_id: invoiceId, client_id: clientId, amount, method },
    })

    // Send payment confirmation email if client has email
    if (invoice.client?.email) {
      // Could trigger send-reminder function with payment confirmation template
      console.log(`Payment confirmation email would be sent to ${invoice.client.email}`)
    }

    return new Response(JSON.stringify({ success: true, payment }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Record payment error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})