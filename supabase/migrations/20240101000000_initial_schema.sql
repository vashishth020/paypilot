-- PayPilot Database Schema for Supabase (PostgreSQL)
-- Run with: supabase db push

-- ============================================
-- ENUMS
-- ============================================

CREATE TYPE business_type AS ENUM (
  'FREELANCER', 'AGENCY', 'CONSULTANT', 'SMALL_BUSINESS', 'OTHER'
);

CREATE TYPE reminder_tone AS ENUM (
  'FRIENDLY', 'PROFESSIONAL', 'FIRM', 'FINAL_NOTICE'
);

CREATE TYPE subscription_status AS ENUM (
  'TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED'
);

CREATE TYPE subscription_tier AS ENUM (
  'STARTER', 'PROFESSIONAL', 'ENTERPRISE'
);

CREATE TYPE membership_role AS ENUM (
  'OWNER', 'ADMIN', 'MEMBER', 'VIEWER'
);

CREATE TYPE invoice_status AS ENUM (
  'DRAFT', 'SENT', 'PENDING', 'OVERDUE', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'
);

CREATE TYPE payment_method AS ENUM (
  'STRIPE', 'BANK_TRANSFER', 'CASH', 'CHECK', 'WIRE', 'OTHER'
);

CREATE TYPE payment_status AS ENUM (
  'PENDING', 'COMPLETED', 'FAILED', 'REFUNDED', 'DISPUTED'
);

CREATE TYPE trigger_type AS ENUM (
  'BEFORE_DUE', 'ON_DUE', 'AFTER_DUE'
);

CREATE TYPE reminder_job_status AS ENUM (
  'PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED', 'CANCELLED'
);

CREATE TYPE email_status AS ENUM (
  'QUEUED', 'SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED', 'FAILED'
);

CREATE TYPE ai_message_type AS ENUM (
  'REMINDER', 'REPLY_SUGGESTION', 'FOLLOW_UP', 'CUSTOM'
);

CREATE TYPE ai_message_status AS ENUM (
  'GENERATED', 'EDITED', 'APPROVED', 'SENT', 'REJECTED'
);

-- ============================================
-- EXTENSIONS
-- ============================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================
-- TABLES
-- ============================================

-- Organizations (tenants)
CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clerk_org_id TEXT UNIQUE, -- Clerk organization ID
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  country TEXT NOT NULL DEFAULT 'US',
  currency TEXT NOT NULL DEFAULT 'USD',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  business_type business_type NOT NULL DEFAULT 'FREELANCER',
  reminder_tone reminder_tone NOT NULL DEFAULT 'PROFESSIONAL',
  email_sender_name TEXT,
  email_sender_address TEXT,
  default_payment_terms INTEGER NOT NULL DEFAULT 30,
  subscription_tier subscription_tier NOT NULL DEFAULT 'STARTER',
  subscription_status subscription_status NOT NULL DEFAULT 'TRIAL',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  trial_ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Users (synced from Clerk via webhook)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clerk_user_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  first_name TEXT,
  last_name TEXT,
  image_url TEXT,
  phone_number TEXT,
  email_verified BOOLEAN DEFAULT FALSE,
  last_sign_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Organization memberships
CREATE TABLE memberships (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role membership_role NOT NULL DEFAULT 'MEMBER',
  invited_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id)
);

-- Clients
CREATE TABLE clients (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  company TEXT,
  email TEXT NOT NULL,
  phone TEXT,
  billing_address JSONB,
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_terms INTEGER NOT NULL DEFAULT 30,
  notes TEXT,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  stripe_customer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Invoices
CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  status invoice_status NOT NULL DEFAULT 'DRAFT',
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  terms TEXT,
  pdf_url TEXT,
  stripe_invoice_id TEXT,
  stripe_payment_intent_id TEXT,
  sent_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, invoice_number)
);

-- Invoice line items
CREATE TABLE invoice_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(12, 2) NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Payments
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  method payment_method NOT NULL DEFAULT 'BANK_TRANSFER',
  status payment_status NOT NULL DEFAULT 'PENDING',
  reference TEXT,
  notes TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stripe_payment_intent_id TEXT,
  stripe_charge_id TEXT,
  stripe_checkout_session_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reminder rules
CREATE TABLE reminder_rules (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_type trigger_type NOT NULL,
  trigger_value INTEGER NOT NULL DEFAULT 0,
  tone reminder_tone NOT NULL DEFAULT 'PROFESSIONAL',
  template TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  send_time TIME NOT NULL DEFAULT '09:00:00',
  business_days_only BOOLEAN NOT NULL DEFAULT TRUE,
  max_retries INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reminder jobs (scheduled executions)
CREATE TABLE reminder_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES reminder_rules(id) ON DELETE CASCADE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status reminder_job_status NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  error_message TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Email logs
CREATE TABLE email_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  to_email TEXT NOT NULL,
  from_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  template TEXT,
  status email_status NOT NULL DEFAULT 'QUEUED',
  resend_id TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  opened_at TIMESTAMPTZ,
  clicked_at TIMESTAMPTZ,
  bounced_at TIMESTAMPTZ,
  complained_at TIMESTAMPTZ,
  unsubscribed_at TIMESTAMPTZ,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- AI generated messages
CREATE TABLE ai_generated_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  type ai_message_type NOT NULL,
  prompt TEXT NOT NULL,
  generated_text TEXT NOT NULL,
  edited_text TEXT,
  tone reminder_tone,
  status ai_message_status NOT NULL DEFAULT 'GENERATED',
  tokens_used INTEGER,
  model TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Subscriptions
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  stripe_subscription_id TEXT UNIQUE,
  stripe_customer_id TEXT,
  status subscription_status NOT NULL,
  tier subscription_tier NOT NULL,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  trial_start TIMESTAMPTZ,
  trial_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  quantity INTEGER NOT NULL DEFAULT 1,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Activity logs
CREATE TABLE activity_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notification preferences
CREATE TABLE notification_preferences (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  email_payments BOOLEAN NOT NULL DEFAULT TRUE,
  email_weekly_digest BOOLEAN NOT NULL DEFAULT TRUE,
  email_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  in_app_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  in_app_payments BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, organization_id)
);

-- Webhook events (for idempotency)
CREATE TABLE webhook_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source TEXT NOT NULL, -- 'stripe', 'resend', 'clerk'
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source, event_id)
);

-- ============================================
-- INDEXES
-- ============================================

-- Organizations
CREATE INDEX idx_organizations_clerk_org_id ON organizations(clerk_org_id);
CREATE INDEX idx_organizations_slug ON organizations(slug);

-- Users
CREATE INDEX idx_users_clerk_user_id ON users(clerk_user_id);
CREATE INDEX idx_users_email ON users(email);

-- Memberships
CREATE INDEX idx_memberships_organization_id ON memberships(organization_id);
CREATE INDEX idx_memberships_user_id ON memberships(user_id);

-- Clients
CREATE INDEX idx_clients_organization_id ON clients(organization_id);
CREATE INDEX idx_clients_email ON clients(email);
CREATE INDEX idx_clients_archived ON clients(archived);
CREATE INDEX idx_clients_stripe_customer_id ON clients(stripe_customer_id);

-- Invoices
CREATE INDEX idx_invoices_organization_id ON invoices(organization_id);
CREATE INDEX idx_invoices_client_id ON invoices(client_id);
CREATE INDEX idx_invoices_status ON invoices(status);
CREATE INDEX idx_invoices_due_date ON invoices(due_date);
CREATE INDEX idx_invoices_stripe_invoice_id ON invoices(stripe_invoice_id);
CREATE INDEX idx_invoices_sent_at ON invoices(sent_at);

-- Invoice items
CREATE INDEX idx_invoice_items_invoice_id ON invoice_items(invoice_id);

-- Payments
CREATE INDEX idx_payments_organization_id ON payments(organization_id);
CREATE INDEX idx_payments_invoice_id ON payments(invoice_id);
CREATE INDEX idx_payments_client_id ON payments(client_id);
CREATE INDEX idx_payments_received_at ON payments(received_at);
CREATE INDEX idx_payments_stripe_payment_intent_id ON payments(stripe_payment_intent_id);

-- Reminder rules
CREATE INDEX idx_reminder_rules_organization_id ON reminder_rules(organization_id);
CREATE INDEX idx_reminder_rules_is_active ON reminder_rules(is_active);

-- Reminder jobs
CREATE INDEX idx_reminder_jobs_organization_id ON reminder_jobs(organization_id);
CREATE INDEX idx_reminder_jobs_invoice_id ON reminder_jobs(invoice_id);
CREATE INDEX idx_reminder_jobs_scheduled_for ON reminder_jobs(scheduled_for);
CREATE INDEX idx_reminder_jobs_status ON reminder_jobs(status);
CREATE INDEX idx_reminder_jobs_idempotency_key ON reminder_jobs(idempotency_key);

-- Email logs
CREATE INDEX idx_email_logs_organization_id ON email_logs(organization_id);
CREATE INDEX idx_email_logs_resend_id ON email_logs(resend_id);
CREATE INDEX idx_email_logs_status ON email_logs(status);
CREATE INDEX idx_email_logs_created_at ON email_logs(created_at);

-- AI messages
CREATE INDEX idx_ai_messages_organization_id ON ai_generated_messages(organization_id);
CREATE INDEX idx_ai_messages_invoice_id ON ai_generated_messages(invoice_id);
CREATE INDEX idx_ai_messages_client_id ON ai_generated_messages(client_id);
CREATE INDEX idx_ai_messages_status ON ai_generated_messages(status);

-- Subscriptions
CREATE INDEX idx_subscriptions_organization_id ON subscriptions(organization_id);
CREATE INDEX idx_subscriptions_stripe_subscription_id ON subscriptions(stripe_subscription_id);

-- Activity logs
CREATE INDEX idx_activity_logs_organization_id ON activity_logs(organization_id);
CREATE INDEX idx_activity_logs_user_id ON activity_logs(user_id);
CREATE INDEX idx_activity_logs_entity ON activity_logs(entity_type, entity_id);
CREATE INDEX idx_activity_logs_created_at ON activity_logs(created_at);

-- Webhook events
CREATE INDEX idx_webhook_events_source_event_id ON webhook_events(source, event_id);
CREATE INDEX idx_webhook_events_processed ON webhook_events(processed);

-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================

-- Enable RLS on all tables
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_generated_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Users can only access data within their organization
-- The organization_id is determined from the Clerk session's org_id claim

-- Helper function to get current user's organization ID from JWT
CREATE OR REPLACE FUNCTION current_org_id() RETURNS UUID AS $$
DECLARE
  org_id TEXT;
BEGIN
  -- Try to get from Clerk JWT claims (org_id)
  org_id := current_setting('request.jwt.claims.org_id', TRUE);
  IF org_id IS NOT NULL THEN
    RETURN org_id::UUID;
  END IF;
  -- Fallback: try to get from custom claim
  org_id := current_setting('request.jwt.claims.organization_id', TRUE);
  IF org_id IS NOT NULL THEN
    RETURN org_id::UUID;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Organizations: users can only see their own organization
CREATE POLICY "Users can view their organization" ON organizations
  FOR SELECT USING (id = current_org_id());

CREATE POLICY "Users can update their organization" ON organizations
  FOR UPDATE USING (id = current_org_id());

-- Memberships: users can see memberships in their org
CREATE POLICY "Users can view org memberships" ON memberships
  FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Admins can manage memberships" ON memberships
  FOR ALL USING (
    organization_id = current_org_id() AND
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.organization_id = current_org_id()
      AND m.user_id = auth.uid()
      AND m.role IN ('OWNER', 'ADMIN')
    )
  );

-- Clients
CREATE POLICY "Users can manage org clients" ON clients
  FOR ALL USING (organization_id = current_org_id());

-- Invoices
CREATE POLICY "Users can manage org invoices" ON invoices
  FOR ALL USING (organization_id = current_org_id());

-- Invoice items
CREATE POLICY "Users can manage org invoice items" ON invoice_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM invoices i
      WHERE i.id = invoice_items.invoice_id
      AND i.organization_id = current_org_id()
    )
  );

-- Payments
CREATE POLICY "Users can manage org payments" ON payments
  FOR ALL USING (organization_id = current_org_id());

-- Reminder rules
CREATE POLICY "Users can manage org reminder rules" ON reminder_rules
  FOR ALL USING (organization_id = current_org_id());

-- Reminder jobs
CREATE POLICY "Users can view org reminder jobs" ON reminder_jobs
  FOR SELECT USING (organization_id = current_org_id());

-- Email logs
CREATE POLICY "Users can view org email logs" ON email_logs
  FOR SELECT USING (organization_id = current_org_id());

-- AI messages
CREATE POLICY "Users can manage org AI messages" ON ai_generated_messages
  FOR ALL USING (organization_id = current_org_id());

-- Subscriptions
CREATE POLICY "Users can view org subscription" ON subscriptions
  FOR SELECT USING (organization_id = current_org_id());

-- Activity logs
CREATE POLICY "Users can view org activity logs" ON activity_logs
  FOR SELECT USING (organization_id = current_org_id());

-- Notification preferences
CREATE POLICY "Users can manage their notification preferences" ON notification_preferences
  FOR ALL USING (
    user_id = auth.uid() AND organization_id = current_org_id()
  );

-- Webhook events (service role only)
CREATE POLICY "Service role can manage webhook events" ON webhook_events
  FOR ALL USING (auth.role() = 'service_role');

-- ============================================
-- TRIGGERS FOR updated_at
-- ============================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply to all tables with updated_at
CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_memberships_updated_at BEFORE UPDATE ON memberships
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_clients_updated_at BEFORE UPDATE ON clients
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_invoices_updated_at BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_invoice_items_updated_at BEFORE UPDATE ON invoice_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_reminder_rules_updated_at BEFORE UPDATE ON reminder_rules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_reminder_jobs_updated_at BEFORE UPDATE ON reminder_jobs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_email_logs_updated_at BEFORE UPDATE ON email_logs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_ai_generated_messages_updated_at BEFORE UPDATE ON ai_generated_messages
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_notification_preferences_updated_at BEFORE UPDATE ON notification_preferences
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- FUNCTIONS
-- ============================================

-- Calculate invoice total from items
CREATE OR REPLACE FUNCTION calculate_invoice_total(invoice_uuid UUID)
RETURNS NUMERIC(12, 2) AS $$
DECLARE
  total NUMERIC(12, 2);
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO total
  FROM invoice_items
  WHERE invoice_id = invoice_uuid;
  RETURN total;
END;
$$ LANGUAGE plpgsql;

-- Update invoice amount when items change
CREATE OR REPLACE FUNCTION update_invoice_amount()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE invoices
  SET
    amount = calculate_invoice_total(NEW.invoice_id),
    subtotal = calculate_invoice_total(NEW.invoice_id)
  WHERE id = NEW.invoice_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_invoice_amount
  AFTER INSERT OR UPDATE OR DELETE ON invoice_items
  FOR EACH ROW EXECUTE FUNCTION update_invoice_amount();

-- Sync user from Clerk webhook
CREATE OR REPLACE FUNCTION handle_clerk_user_webhook()
RETURNS TRIGGER AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    INSERT INTO users (clerk_user_id, email, first_name, last_name, image_url, phone_number, email_verified)
    VALUES (NEW.id, NEW.primary_email_address_id, NEW.first_name, NEW.last_name, NEW.image_url, NEW.primary_phone_number_id, NEW.email_addresses[0].verification.status = 'verified')
    ON CONFLICT (clerk_user_id) DO UPDATE SET
      email = EXCLUDED.email,
      first_name = EXCLUDED.first_name,
      last_name = EXCLUDED.last_name,
      image_url = EXCLUDED.image_url,
      phone_number = EXCLUDED.phone_number,
      email_verified = EXCLUDED.email_verified,
      updated_at = NOW();
  ELSIF (TG_OP = 'UPDATE') THEN
    UPDATE users SET
      email = NEW.primary_email_address_id,
      first_name = NEW.first_name,
      last_name = NEW.last_name,
      image_url = NEW.image_url,
      phone_number = NEW.primary_phone_number_id,
      email_verified = NEW.email_addresses[0].verification.status = 'verified',
      last_sign_in_at = NEW.last_sign_in_at,
      updated_at = NOW()
    WHERE clerk_user_id = NEW.id;
  ELSIF (TG_OP = 'DELETE') THEN
    DELETE FROM users WHERE clerk_user_id = OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- SEED DATA (for demo)
-- ============================================

-- Insert sample organization (will be created via demo API)
-- INSERT INTO organizations (name, slug, clerk_org_id) VALUES ('Demo Company', 'demo-company', 'clerk_org_demo');

-- ============================================
-- REALTIME PUBLICATION
-- ============================================

ALTER PUBLICATION supabase_realtime ADD TABLE invoices;
ALTER PUBLICATION supabase_realtime ADD TABLE payments;
ALTER PUBLICATION supabase_realtime ADD TABLE reminder_jobs;
ALTER PUBLICATION supabase_realtime ADD TABLE clients;