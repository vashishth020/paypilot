-- Add invoice prefix and counter to organizations
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS invoice_prefix TEXT DEFAULT 'INV';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS invoice_counter INTEGER DEFAULT 0;

-- Add created_by to invoices
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- Add email_logs table for tracking sent emails
CREATE TABLE IF NOT EXISTS email_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    to_email TEXT NOT NULL,
    from_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    template TEXT,
    status email_status DEFAULT 'QUEUED',
    resend_id TEXT,
    error_message TEXT,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Email status enum already exists from migration 001

-- Index for email logs
CREATE INDEX IF NOT EXISTS idx_email_logs_org ON email_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_created ON email_logs(created_at);

-- RLS for email_logs
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view email logs" ON email_logs;
DROP POLICY IF EXISTS "System can manage email logs" ON email_logs;

CREATE POLICY "Org members can view email logs" ON email_logs
    FOR SELECT USING (organization_id = current_org_id());

CREATE POLICY "System can manage email logs" ON email_logs
    FOR ALL USING (true);

-- Update reminder_jobs to have idempotency_key if not exists
ALTER TABLE reminder_jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

-- Add index for idempotency key
CREATE INDEX IF NOT EXISTS idx_reminder_jobs_idempotency ON reminder_jobs(idempotency_key);