-- RPC function to increment subscription usage counters
CREATE OR REPLACE FUNCTION increment_usage(org_id UUID, field TEXT)
RETURNS VOID AS $$
DECLARE
    period_start DATE := date_trunc('month', NOW())::DATE;
    period_end DATE := (date_trunc('month', NOW()) + interval '1 month')::DATE;
BEGIN
    -- Insert or update the usage record for the current period
    INSERT INTO subscription_usage (organization_id, period_start, period_end, invoices_count, clients_count, ai_messages_count, emails_sent)
    VALUES (org_id, period_start, period_end, 0, 0, 0, 0)
    ON CONFLICT (organization_id, period_start) DO UPDATE SET
        invoices_count = subscription_usage.invoices_count + CASE WHEN field = 'invoices_count' THEN 1 ELSE 0 END,
        clients_count = subscription_usage.clients_count + CASE WHEN field = 'clients_count' THEN 1 ELSE 0 END,
        ai_messages_count = subscription_usage.ai_messages_count + CASE WHEN field = 'ai_messages_count' THEN 1 ELSE 0 END,
        emails_sent = subscription_usage.emails_sent + CASE WHEN field = 'emails_sent' THEN 1 ELSE 0 END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RPC function to increment client totals
CREATE OR REPLACE FUNCTION increment_client_totals(client_id UUID, paid_amount NUMERIC)
RETURNS VOID AS $$
BEGIN
    UPDATE clients
    SET total_paid = total_paid + paid_amount,
        outstanding_balance = GREATEST(0, total_invoiced - total_paid - paid_amount)
    WHERE id = client_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RPC function to get organization by clerk_org_id
CREATE OR REPLACE FUNCTION get_org_by_clerk_id(clerk_org_id TEXT)
RETURNS TABLE (id UUID, name TEXT, slug TEXT) AS $$
BEGIN
    RETURN QUERY
    SELECT o.id, o.name, o.slug
    FROM organizations o
    WHERE o.clerk_org_id = clerk_org_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RPC function to check subscription limits
CREATE OR REPLACE FUNCTION check_subscription_limit(org_id UUID, resource_type TEXT, increment_by INTEGER DEFAULT 1)
RETURNS BOOLEAN AS $$
DECLARE
    current_usage INTEGER;
    max_limit INTEGER;
    org_tier TEXT;
BEGIN
    SELECT o.subscription_tier INTO org_tier FROM organizations o WHERE o.id = org_id;

    CASE org_tier
        WHEN 'STARTER' THEN
            CASE resource_type
                WHEN 'invoices' THEN max_limit := 50;
                WHEN 'clients' THEN max_limit := 100;
                WHEN 'ai_messages' THEN max_limit := 10;
                WHEN 'emails' THEN max_limit := 500;
                WHEN 'team_members' THEN max_limit := 1;
                ELSE max_limit := -1;
            END CASE;
        WHEN 'PROFESSIONAL' THEN
            CASE resource_type
                WHEN 'invoices' THEN max_limit := 500;
                WHEN 'clients' THEN max_limit := 1000;
                WHEN 'ai_messages' THEN max_limit := 100;
                WHEN 'emails' THEN max_limit := 5000;
                WHEN 'team_members' THEN max_limit := 3;
                ELSE max_limit := -1;
            END CASE;
        WHEN 'ENTERPRISE' THEN
            max_limit := -1; -- Unlimited
        ELSE
            max_limit := 50; -- Default to starter
    END CASE;

    IF max_limit = -1 THEN
        RETURN TRUE; -- Unlimited
    END IF;

    -- Get current usage for this period
    SELECT
        CASE resource_type
            WHEN 'invoices' THEN invoices_count
            WHEN 'clients' THEN clients_count
            WHEN 'ai_messages' THEN ai_messages_count
            WHEN 'emails' THEN emails_sent
            ELSE 0
        END
    INTO current_usage
    FROM subscription_usage
    WHERE organization_id = org_id
    AND period_start = date_trunc('month', NOW())::DATE;

    RETURN (current_usage + increment_by) <= max_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION increment_usage(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION increment_client_totals(UUID, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION get_org_by_clerk_id(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION check_subscription_limit(UUID, TEXT, INTEGER) TO authenticated;