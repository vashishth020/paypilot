import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { Webhook } from "https://esm.sh/standardwebhooks@1"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, svix-id, svix-timestamp, svix-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const webhookSecret = Deno.env.get("CLERK_WEBHOOK_SECRET")!

    const supabase = createClient(supabaseUrl, supabaseKey)

    const payload = await req.text()
    const headers = Object.fromEntries(req.headers)

    const wh = new Webhook(webhookSecret)
    const evt = wh.verify(payload, headers)

    console.log(`Clerk webhook: ${evt.type}`)

    switch (evt.type) {
      case "organization.created":
      case "organization.updated": {
        const org = evt.data
        await supabase.from("organizations").upsert({
          clerk_org_id: org.id,
          name: org.name,
          slug: org.slug || org.id,
          logo_url: org.image_url,
          updated_at: new Date().toISOString(),
        }, { onConflict: "clerk_org_id" })
        break
      }

      case "organization.deleted": {
        const org = evt.data
        await supabase.from("organizations").delete().eq("clerk_org_id", org.id)
        break
      }

      case "user.created":
      case "user.updated": {
        const user = evt.data
        const primaryEmail = user.email_addresses?.find(e => e.id === user.primary_email_address_id)
        const primaryPhone = user.phone_numbers?.find(p => p.id === user.primary_phone_number_id)

        await supabase.from("users").upsert({
          clerk_user_id: user.id,
          email: primaryEmail?.email_address || "",
          first_name: user.first_name,
          last_name: user.last_name,
          image_url: user.image_url,
          phone_number: primaryPhone?.phone_number,
          email_verified: primaryEmail?.verification?.status === "verified",
          last_sign_in_at: user.last_sign_in_at ? new Date(user.last_sign_in_at).toISOString() : null,
          updated_at: new Date().toISOString(),
        }, { onConflict: "clerk_user_id" })
        break
      }

      case "user.deleted": {
        const user = evt.data
        await supabase.from("users").delete().eq("clerk_user_id", user.id)
        break
      }

      case "organizationMembership.created":
      case "organizationMembership.updated": {
        const membership = evt.data
        const userId = membership.public_user_data?.user_id

        // Get internal UUIDs
        const { data: org } = await supabase.from("organizations").select("id").eq("clerk_org_id", membership.organization_id).single()
        const { data: user } = await supabase.from("users").select("id").eq("clerk_user_id", userId).single()

        if (org && user) {
          await supabase.from("memberships").upsert({
            organization_id: org.id,
            user_id: user.id,
            role: membership.role,
            updated_at: new Date().toISOString(),
          }, { onConflict: "organization_id,user_id" })
        }
        break
      }

      case "organizationMembership.deleted": {
        const membership = evt.data
        const userId = membership.public_user_data?.user_id

        const { data: org } = await supabase.from("organizations").select("id").eq("clerk_org_id", membership.organization_id).single()
        const { data: user } = await supabase.from("users").select("id").eq("clerk_user_id", userId).single()

        if (org && user) {
          await supabase.from("memberships").delete().eq("organization_id", org.id).eq("user_id", user.id)
        }
        break
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Clerk webhook error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})