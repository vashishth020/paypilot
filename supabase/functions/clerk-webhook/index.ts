import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { Webhook } from "https://esm.sh/svix@1"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, svix-id, svix-timestamp, svix-signature",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const webhookSecret = Deno.env.get("CLERK_WEBHOOK_SECRET")!

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Verify webhook signature
    const payload = await req.text()
    const headers = Object.fromEntries(req.headers.entries())
    const svixId = headers["svix-id"]
    const svixTimestamp = headers["svix-timestamp"]
    const svixSignature = headers["svix-signature"]

    if (!svixId || !svixTimestamp || !svixSignature) {
      return new Response("Missing svix headers", { status: 400 })
    }

    const wh = new Webhook(webhookSecret)
    let evt: any
    try {
      evt = wh.verify(payload, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      })
    } catch (err) {
      console.error("Webhook verification failed:", err)
      return new Response("Invalid signature", { status: 400 })
    }

    const { type, data } = evt

    console.log(`Clerk webhook: ${type}`)

    switch (type) {
      case "user.created": {
        const { id, email_addresses, first_name, last_name, image_url, phone_numbers } = data
        const primaryEmail = email_addresses.find((e: any) => e.id === data.primary_email_address_id)
        const primaryPhone = phone_numbers.find((p: any) => p.id === data.primary_phone_number_id)

        const { error } = await supabase.from("users").upsert({
          clerk_user_id: id,
          email: primaryEmail?.email_address,
          first_name,
          last_name,
          image_url,
          phone_number: primaryPhone?.phone_number,
          email_verified: primaryEmail?.verification?.status === "verified",
          last_sign_in_at: data.last_sign_in_at ? new Date(data.last_sign_in_at).toISOString() : null,
        }, { onConflict: "clerk_user_id" })

        if (error) throw error
        break
      }

      case "user.updated": {
        const { id, email_addresses, first_name, last_name, image_url, phone_numbers, last_sign_in_at } = data
        const primaryEmail = email_addresses.find((e: any) => e.id === data.primary_email_address_id)
        const primaryPhone = phone_numbers.find((p: any) => p.id === data.primary_phone_number_id)

        const { error } = await supabase.from("users").update({
          email: primaryEmail?.email_address,
          first_name,
          last_name,
          image_url,
          phone_number: primaryPhone?.phone_number,
          email_verified: primaryEmail?.verification?.status === "verified",
          last_sign_in_at: last_sign_in_at ? new Date(last_sign_in_at).toISOString() : null,
        }).eq("clerk_user_id", id)

        if (error) throw error
        break
      }

      case "user.deleted": {
        const { id } = data
        const { error } = await supabase.from("users").delete().eq("clerk_user_id", id)
        if (error) throw error
        break
      }

      case "organization.created": {
        const { id, name, slug, image_url } = data
        const { error } = await supabase.from("organizations").upsert({
          clerk_org_id: id,
          name,
          slug: slug || name.toLowerCase().replace(/\s+/g, "-"),
          logo_url: image_url,
        }, { onConflict: "clerk_org_id" })

        if (error) throw error
        break
      }

      case "organization.updated": {
        const { id, name, slug, image_url } = data
        const { error } = await supabase.from("organizations").update({
          name,
          slug: slug || name.toLowerCase().replace(/\s+/g, "-"),
          logo_url: image_url,
        }).eq("clerk_org_id", id)

        if (error) throw error
        break
      }

      case "organization.deleted": {
        const { id } = data
        const { error } = await supabase.from("organizations").delete().eq("clerk_org_id", id)
        if (error) throw error
        break
      }

      case "organizationMembership.created":
      case "organizationMembership.updated": {
        const { id, organization_id, public_user_data, role } = data
        const userId = public_user_data?.user_id

        // Get internal user ID
        const { data: user } = await supabase
          .from("users")
          .select("id")
          .eq("clerk_user_id", userId)
          .single()

        if (!user) break

        const { error } = await supabase.from("memberships").upsert({
          organization_id,
          user_id: user.id,
          role: role.toUpperCase(),
          accepted_at: new Date().toISOString(),
        }, { onConflict: "organization_id,user_id" })

        if (error) throw error
        break
      }

      case "organizationMembership.deleted": {
        const { organization_id, public_user_data } = data
        const userId = public_user_data?.user_id

        const { data: user } = await supabase
          .from("users")
          .select("id")
          .eq("clerk_user_id", userId)
          .single()

        if (!user) break

        const { error } = await supabase.from("memberships").delete()
          .eq("organization_id", organization_id)
          .eq("user_id", user.id)

        if (error) throw error
        break
      }

      default:
        console.log(`Unhandled event type: ${type}`)
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("Clerk webhook error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})