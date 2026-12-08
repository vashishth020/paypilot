-- Enable RLS on all tables (idempotent)
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to get current user's organization from JWT
CREATE OR REPLACE FUNCTION current_org_id()
RETURNS UUID AS $$
BEGIN
    RETURN (current_setting('request.jwt.claims', true)::jsonb ->> 'org_id')::UUID;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- Drop existing policies first (idempotent)
DROP POLICY IF EXISTS "Users can view their organization" ON organizations;
DROP POLICY IF EXISTS "Admins can update organization" ON organizations;
DROP POLICY IF EXISTS "Users can view org users" ON users;
DROP POLICY IF EXISTS "Users can update themselves" ON users;
DROP POLICY IF EXISTS "Users can view org memberships" ON memberships;
DROP POLICY IF EXISTS "Admins can manage memberships" ON memberships;
DROP POLICY IF EXISTS "Org members can view clients" ON clients;
DROP POLICY IF EXISTS "Org members can create clients" ON clients;
DROP POLICY IF EXISTS "Org members can update clients" ON clients;
DROP POLICY IF EXISTS "Admins can delete clients" ON clients;
DROP POLICY IF EXISTS "Org members can view invoices" ON invoices;
DROP POLICY IF EXISTS "Org members can create invoices" ON invoices;
DROP POLICY IF EXISTS "Org members can update invoices" ON invoices;
DROP POLICY IF EXISTS "Admins can delete invoices" ON invoices;
DROP POLICY IF EXISTS "Org members can view invoice items" ON invoice_items;
DROP POLICY IF EXISTS "Org members can manage invoice items" ON invoice_items;
DROP POLICY IF EXISTS "Org members can view payments" ON payments;
DROP POLICY IF EXISTS "Org members can create payments" ON payments;
DROP POLICY IF EXISTS "Org members can update payments" ON payments;
DROP POLICY IF EXISTS "Admins can delete payments" ON payments;
DROP POLICY IF EXISTS "Org members can view reminder rules" ON reminder_rules;
DROP POLICY IF EXISTS "Org members can manage reminder rules" ON reminder_rules;
DROP POLICY IF EXISTS "Org members can view reminder jobs" ON reminder_jobs;
DROP POLICY IF EXISTS "System can manage reminder jobs" ON reminder_jobs;
DROP POLICY IF EXISTS "Org members can view AI messages" ON ai_messages;
DROP POLICY IF EXISTS "Org members can manage AI messages" ON ai_messages;
DROP POLICY IF EXISTS "Org members can view activity logs" ON activity_logs;
DROP POLICY IF EXISTS "System can insert activity logs" ON activity_logs;
DROP POLICY IF EXISTS "Users can view their notification prefs" ON notification_preferences;
DROP POLICY IF EXISTS "Users can manage their notification prefs" ON notification_preferences;
DROP POLICY IF EXISTS "Org members can view subscription usage" ON subscription_usage;
DROP POLICY IF EXISTS "System can manage subscription usage" ON subscription_usage;
DROP POLICY IF EXISTS "Org members can view email logs" ON email_logs;
DROP POLICY IF EXISTS "System can manage email logs" ON email_logs;

-- Organizations: users can only see their own organization
CREATE POLICY "Users can view their organization" ON organizations
    FOR SELECT USING (id = current_org_id());

CREATE POLICY "Admins can update organization" ON organizations
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM memberships
            WHERE organization_id = organizations.id
            AND user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
            AND role IN ('owner', 'admin')
        )
    );

-- Users: users can see users in their organization
CREATE POLICY "Users can view org users" ON users
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM memberships
            WHERE user_id = users.id
            AND organization_id = current_org_id()
        )
    );

CREATE POLICY "Users can update themselves" ON users
    FOR UPDATE USING (
        clerk_user_id = current_setting('request.jwt.claims', true)::jsonb ->> 'sub'
    );

-- Memberships: users can see memberships in their org
CREATE POLICY "Users can view org memberships" ON memberships
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Admins can manage memberships" ON memberships
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM memberships m
            WHERE m.organization_id = memberships.organization_id
            AND m.user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
            AND m.role IN ('owner', 'admin')
        )
    );

-- Clients: org members can CRUD
CREATE POLICY "Org members can view clients" ON clients
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Org members can create clients" ON clients
    FOR INSERT WITH CHECK (organization_id = current_org_id());

CREATE POLICY "Org members can update clients" ON clients
    FOR UPDATE USING (organization_id = current_org_id());

CREATE POLICY "Admins can delete clients" ON clients
    FOR DELETE USING (
        EXISTS (
            SELECT 1 FROM memberships
            WHERE organization_id = clients.organization_id
            AND user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
            AND role IN ('owner', 'admin')
        )
    );

-- Invoices: org members can CRUD
CREATE POLICY "Org members can view invoices" ON invoices
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Org members can create invoices" ON invoices
    FOR INSERT WITH CHECK (organization_id = current_org_id());

CREATE POLICY "Org members can update invoices" ON invoices
    FOR UPDATE USING (organization_id = current_org_id());

CREATE POLICY "Admins can delete invoices" ON invoices
    FOR DELETE USING (
        EXISTS (
            SELECT 1 FROM memberships
            WHERE organization_id = invoices.organization_id
            AND user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
            AND role IN ('owner', 'admin')
        )
    );

-- Invoice items: follow invoice permissions
CREATE POLICY "Org members can view invoice items" ON invoice_items
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM invoices
            WHERE invoices.id = invoice_items.invoice_id
            AND invoices.organization_id = current_org_id()
        )
    );

CREATE POLICY "Org members can manage invoice items" ON invoice_items
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM invoices
            WHERE invoices.id = invoice_items.invoice_id
            AND invoices.organization_id = current_org_id()
        )
    );

-- Payments: org members can CRUD
CREATE POLICY "Org members can view payments" ON payments
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Org members can create payments" ON payments
    FOR INSERT WITH CHECK (organization_id = current_org_id());

CREATE POLICY "Org members can update payments" ON payments
    FOR UPDATE USING (organization_id = current_org_id());

CREATE POLICY "Admins can delete payments" ON payments
    FOR DELETE USING (
        EXISTS (
            SELECT 1 FROM memberships
            WHERE organization_id = payments.organization_id
            AND user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
            AND role IN ('owner', 'admin')
        )
    );

-- Reminder rules: org members can CRUD
CREATE POLICY "Org members can view reminder rules" ON reminder_rules
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Org members can manage reminder rules" ON reminder_rules
    FOR ALL USING (organization_id = current_org_id());

-- Reminder jobs: org members can view, system can manage
CREATE POLICY "Org members can view reminder jobs" ON reminder_jobs
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "System can manage reminder jobs" ON reminder_jobs
    FOR ALL USING (true);

-- AI messages: org members can CRUD
CREATE POLICY "Org members can view AI messages" ON ai_messages
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "Org members can manage AI messages" ON ai_messages
    FOR ALL USING (organization_id = current_org_id());

-- Activity logs: org members can view
CREATE POLICY "Org members can view activity logs" ON activity_logs
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "System can insert activity logs" ON activity_logs
    FOR INSERT WITH CHECK (true);

-- Notification preferences: users can manage their own
CREATE POLICY "Users can view their notification prefs" ON notification_preferences
    FOR SELECT USING (
        user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
    );

CREATE POLICY "Users can manage their notification prefs" ON notification_preferences
    FOR ALL USING (
        user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::UUID
    );

-- Subscription usage: org members can view
CREATE POLICY "Org members can view subscription usage" ON subscription_usage
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "System can manage subscription usage" ON subscription_usage
    FOR ALL USING (true);