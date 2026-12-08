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

    const { organizationId, clientId, issueDate, dueDate, currency, items, notes, paymentTerms, sendEmail } = await req.json()

    if (!organizationId || !clientId || !issueDate || !dueDate || !items || items.length === 0) {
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

    // Verify client belongs to organization
    const { data: client } = await supabase
      .from("clients")
      .select("*")
      .eq("id", clientId)
      .eq("organization_id", organizationId)
      .single()

    if (!client) {
      return new Response(JSON.stringify({ error: "Client not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Get organization settings for invoice numbering
    const { data: org } = await supabase
      .from("organizations")
      .select("invoice_prefix, invoice_counter")
      .eq("id", organizationId)
      .single()

    if (!org) {
      return new Response(JSON.stringify({ error: "Organization not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    // Generate invoice number
    const counter = (org.invoice_counter || 0) + 1
    const prefix = org.invoice_prefix || "INV"
    const invoiceNumber = `${prefix}-${counter.toString().padStart(5, '0')}`

    // Calculate totals
    const amount = items.reduce((sum: number, item: any) => sum + (item.quantity * item.unit_price), 0)

    // Create invoice
    const { data: invoice, error: invoiceError } = await supabase
      .from("invoices")
      .insert({
        organization_id: organizationId,
        client_id: clientId,
        invoice_number: invoiceNumber,
        status: "DRAFT",
        issue_date: issueDate,
        due_date: dueDate,
        currency: currency || "USD",
        amount,
        outstanding: amount,
        payment_terms: paymentTerms || 30,
        notes,
        created_by: user.id,
      })
      .select()
      .single()

    if (invoiceError) throw invoiceError

    // Create invoice items
    const invoiceItems = items.map((item: any, index: number) => ({
      invoice_id: invoice.id,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      sort_order: index,
    }))

    const { error: itemsError } = await supabase
      .from("invoice_items")
      .insert(invoiceItems)

    if (itemsError) throw itemsError

    // Update organization invoice counter
    await supabase.from("organizations").update({
      invoice_counter: counter,
    }).eq("id", organizationId)

    // Log activity
    await supabase.from("activity_logs").insert({
      organization_id: organizationId,
      user_id: user.id,
      action: "invoice_created",
      entity_type: "invoice",
      entity_id: invoice.id,
      metadata: { invoice_number: invoiceNumber, client_id: clientId, amount },
    })

    // If sendEmail is true, send the invoice
    if (sendEmail) {
      // This would trigger the send-reminder function or a dedicated send-invoice function
      // For now, just update status to SENT
      await supabase.from("invoices").update({
        status: "SENT",
        sent_at: new Date().toISOString(),
      }).eq("id", invoice.id)
    }

    // Increment usage
    await supabase.rpc("increment_usage", { org_id: organizationId, field: "invoices_count" })

    return new Response(JSON.stringify({ success: true, invoice }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Create invoice error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})