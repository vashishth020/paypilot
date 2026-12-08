import { createBrowserClient } from '@supabase/ssr'

// Client-side Supabase client for direct database access
export const createSupabaseBrowserClient = () => {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

// Server-side client (for API routes)
export const createSupabaseServerClient = () => {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

// Types matching our database schema
export type Organization = {
  id: string
  clerk_org_id: string | null
  name: string
  slug: string
  logo_url: string | null
  country: string
  currency: string
  timezone: string
  business_type: BusinessType
  reminder_tone: ReminderTone
  email_sender_name: string | null
  email_sender_address: string | null
  default_payment_terms: number
  subscription_tier: SubscriptionTier
  subscription_status: SubscriptionStatus
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  trial_ends_at: string | null
  created_at: string
  updated_at: string
}

export type User = {
  id: string
  clerk_user_id: string
  email: string
  first_name: string | null
  last_name: string | null
  image_url: string | null
  phone_number: string | null
  email_verified: boolean
  last_sign_in_at: string | null
  created_at: string
  updated_at: string
}

export type Membership = {
  id: string
  organization_id: string
  user_id: string
  role: MembershipRole
  invited_at: string | null
  accepted_at: string | null
  created_at: string
  updated_at: string
}

export type Client = {
  id: string
  organization_id: string
  name: string
  company: string | null
  email: string
  phone: string | null
  billing_address: Record<string, any> | null
  currency: string
  payment_terms: number
  notes: string | null
  archived: boolean
  archived_at: string | null
  stripe_customer_id: string | null
  created_at: string
  updated_at: string
}

export type Invoice = {
  id: string
  organization_id: string
  client_id: string
  invoice_number: string
  status: InvoiceStatus
  issue_date: string
  due_date: string
  amount: number
  currency: string
  subtotal: number
  tax_amount: number
  discount_amount: number
  notes: string | null
  terms: string | null
  pdf_url: string | null
  stripe_invoice_id: string | null
  stripe_payment_intent_id: string | null
  sent_at: string | null
  paid_at: string | null
  cancelled_at: string | null
  created_at: string
  updated_at: string
}

export type InvoiceItem = {
  id: string
  invoice_id: string
  description: string
  quantity: number
  unit_price: number
  amount: number
  sort_order: number
  created_at: string
  updated_at: string
}

export type Payment = {
  id: string
  organization_id: string
  invoice_id: string | null
  client_id: string
  amount: number
  currency: string
  method: PaymentMethod
  status: PaymentStatus
  reference: string | null
  notes: string | null
  received_at: string
  stripe_payment_intent_id: string | null
  stripe_charge_id: string | null
  stripe_checkout_session_id: string | null
  created_at: string
  updated_at: string
}

export type ReminderRule = {
  id: string
  organization_id: string
  name: string
  trigger_type: TriggerType
  trigger_value: number
  tone: ReminderTone
  template: string
  is_active: boolean
  send_time: string
  business_days_only: boolean
  max_retries: number
  created_at: string
  updated_at: string
}

export type ReminderJob = {
  id: string
  organization_id: string
  invoice_id: string
  rule_id: string
  scheduled_for: string
  status: ReminderJobStatus
  attempts: number
  last_attempt_at: string | null
  error_message: string | null
  idempotency_key: string
  sent_at: string | null
  created_at: string
  updated_at: string
}

export type AiGeneratedMessage = {
  id: string
  organization_id: string
  invoice_id: string | null
  client_id: string | null
  type: AiMessageType
  prompt: string
  generated_text: string
  edited_text: string | null
  tone: ReminderTone | null
  status: AiMessageStatus
  tokens_used: number | null
  model: string | null
  sent_at: string | null
  created_at: string
  updated_at: string
}

export type Subscription = {
  id: string
  organization_id: string
  stripe_subscription_id: string | null
  stripe_customer_id: string | null
  status: SubscriptionStatus
  tier: SubscriptionTier
  current_period_start: string | null
  current_period_end: string | null
  trial_start: string | null
  trial_end: string | null
  cancel_at_period_end: boolean
  canceled_at: string | null
  quantity: number
  metadata: Record<string, any> | null
  created_at: string
  updated_at: string
}

export type ActivityLog = {
  id: string
  organization_id: string
  user_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  metadata: Record<string, any> | null
  ip_address: string | null
  user_agent: string | null
  created_at: string
}

// Enums
export type BusinessType = 'FREELANCER' | 'AGENCY' | 'CONSULTANT' | 'SMALL_BUSINESS' | 'OTHER'
export type ReminderTone = 'FRIENDLY' | 'PROFESSIONAL' | 'FIRM' | 'FINAL_NOTICE'
export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED'
export type SubscriptionTier = 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE'
export type MembershipRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER'
export type InvoiceStatus = 'DRAFT' | 'SENT' | 'PENDING' | 'OVERDUE' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED'
export type PaymentMethod = 'STRIPE' | 'BANK_TRANSFER' | 'CASH' | 'CHECK' | 'WIRE' | 'OTHER'
export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED' | 'DISPUTED'
export type TriggerType = 'BEFORE_DUE' | 'ON_DUE' | 'AFTER_DUE'
export type ReminderJobStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'SKIPPED' | 'CANCELLED'
export type EmailStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'OPENED' | 'CLICKED' | 'BOUNCED' | 'COMPLAINED' | 'UNSUBSCRIBED' | 'FAILED'
export type AiMessageType = 'REMINDER' | 'REPLY_SUGGESTION' | 'FOLLOW_UP' | 'CUSTOM'
export type AiMessageStatus = 'GENERATED' | 'EDITED' | 'APPROVED' | 'SENT' | 'REJECTED'

// API response types
export type PaginatedResponse<T> = {
  data: T[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}