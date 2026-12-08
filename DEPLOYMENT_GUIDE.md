# PayPilot Deployment Guide

This guide walks you through deploying the complete PayPilot application with all integrated services.

## Prerequisites

- GitHub account (linked to Vercel, Supabase, Clerk, Stripe, Resend, PostHog, Cloudflare)
- Node.js 20+ installed locally
- Domain name configured in Cloudflare

## 1. GitHub Repository Setup

```bash
# Initialize git (if not already done)
cd paypilot
git init
git add .
git commit -m "Initial commit: PayPilot SaaS application"

# Create GitHub repository (via GitHub CLI or web)
gh repo create paypilot --private --source=. --remote=origin --push
```

## 2. Supabase Setup

### Create Project
1. Go to [Supabase Dashboard](https://supabase.com/dashboard)
2. Click "New Project"
3. Choose organization, enter project name: `paypilot`
4. Set database password (save it!)
5. Choose region closest to users
6. Wait for project to be ready

### Run Migrations
1. Go to SQL Editor in Supabase Dashboard
2. Run migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_rpc_functions.sql`
   - `supabase/migrations/004_org_invoice_fields.sql`

### Configure Edge Functions
1. Go to Edge Functions in Supabase Dashboard
2. Deploy each function from `supabase/functions/`:
   - `webhook-clerk`
   - `webhook-stripe`
   - `send-reminder`
   - `reminder-scheduler`
   - `ai-generate`
   - `ai-generate-reminder`
   - `ai-generate-reply`
   - `ai-classify-response`
   - `create-checkout-session`
   - `create-portal-session`
   - `cancel-subscription`
   - `create-invoice`
   - `record-payment`
   - `resend-webhook`

### Set Environment Variables (Supabase Dashboard → Settings → Edge Functions)
```
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
CLERK_WEBHOOK_SECRET=whsec_your-clerk-webhook-secret
STRIPE_SECRET_KEY=sk_test_your-stripe-secret
STRIPE_WEBHOOK_SECRET=whsec_your-stripe-webhook-secret
RESEND_API_KEY=re_your-resend-key
OPENAI_API_KEY=sk-your-openai-key
VITE_APP_URL=https://your-domain.com
VITE_API_URL=/api
```

## 3. Clerk Setup

### Create Application
1. Go to [Clerk Dashboard](https://dashboard.clerk.com)
2. Click "Create Application"
3. Name: `PayPilot`
4. Choose authentication methods (Email, Google, GitHub, etc.)
5. Enable Organizations feature

### Configure Settings
1. **Authentication → Settings**
   - Enable "Organizations"
   - Set "After sign in" URL: `/dashboard`
   - Set "After sign up" URL: `/dashboard`

2. **Email Templates** - Customize if desired

3. **Webhooks**
   - Add endpoint: `https://your-domain.com/api/webhook/clerk`
   - Select events: `organization.*`, `user.*`, `organizationMembership.*`
   - Copy signing secret → `CLERK_WEBHOOK_SECRET`

### Get Keys
- Publishable Key → `VITE_CLERK_PUBLISHABLE_KEY`
- Secret Key → `CLERK_SECRET_KEY`

## 4. Stripe Setup

### Create Account
1. Go to [Stripe Dashboard](https://dashboard.stripe.com)
2. Complete account setup
3. Enable "Billing" and "Customer Portal"

### Create Products & Prices
Create three subscription products:
1. **Starter** - $0/month
2. **Professional** - $29/month
3. **Enterprise** - $99/month

For each, create a recurring monthly price. Copy Price IDs:
- `STRIPE_STARTER_PRICE_ID`
- `STRIPE_PROFESSIONAL_PRICE_ID`
- `STRIPE_ENTERPRISE_PRICE_ID`

### Webhooks
1. Go to Developers → Webhooks
2. Add endpoint: `https://your-domain.com/api/webhook/stripe`
3. Select events:
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `customer.created`
4. Copy signing secret → `STRIPE_WEBHOOK_SECRET`

### Get Keys
- Secret Key → `STRIPE_SECRET_KEY`
- Publishable Key → `VITE_STRIPE_PUBLISHABLE_KEY`

## 5. Resend Setup

### Create Account
1. Go to [Resend Dashboard](https://resend.com)
2. Verify domain (add DNS records in Cloudflare)
3. Create API Key → `RESEND_API_KEY`

### Domain Configuration
- Add `billing@yourdomain.com` as verified sender
- Or use Resend's shared domain for testing

## 6. PostHog Setup

### Create Project
1. Go to [PostHog Dashboard](https://app.posthog.com)
2. Create project: `PayPilot`
3. Copy Project API Key → `VITE_POSTHOG_KEY`
4. Copy Instance Address → `VITE_POSTHOG_HOST` (e.g., `https://app.posthog.com`)

## 7. Cloudflare DNS Setup

### Add Domain
1. Add your domain to Cloudflare
2. Update nameservers at registrar

### DNS Records
| Type | Name | Content | Proxy |
|------|------|---------|-------|
| CNAME | @ | cname.vercel-dns.com | Proxied |
| CNAME | www | cname.vercel-dns.com | Proxied |
| TXT | @ | resend-verification-code | Proxied |
| MX | @ | resend-smtp-server | Proxied |

## 8. Vercel Deployment

### Connect Repository
1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click "Add New..." → "Project"
3. Import `paypilot` repository from GitHub
3. Framework Preset: Vite
4. Root Directory: `.` (or `paypilot` if in subfolder)

### Environment Variables (Vercel Dashboard → Settings → Environment Variables)
```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
VITE_CLERK_PUBLISHABLE_KEY=pk_test_your-key
CLERK_SECRET_KEY=sk_test_your-key
CLERK_WEBHOOK_SECRET=whsec_your-webhook-secret
RESEND_API_KEY=re_your-key
STRIPE_SECRET_KEY=sk_test_your-key
STRIPE_WEBHOOK_SECRET=whsec_your-webhook-secret
STRIPE_STARTER_PRICE_ID=price_xxx
STRIPE_PROFESSIONAL_PRICE_ID=price_xxx
STRIPE_ENTERPRISE_PRICE_ID=price_xxx
VITE_POSTHOG_KEY=phc_your-key
VITE_POSTHOG_HOST=https://app.posthog.com
VITE_API_URL=/api
VITE_APP_URL=https://your-domain.com
OPENAI_API_KEY=sk-your-openai-key
```

### Deploy
1. Click "Deploy"
2. Wait for build to complete
3. Add custom domain in Vercel → Settings → Domains

## 9. GitHub Actions CI/CD

### Add Secrets (GitHub → Settings → Secrets and variables → Actions)
```
VERCEL_TOKEN=your-vercel-token
VERCEL_ORG_ID=your-org-id
VERCEL_PROJECT_ID=your-project-id
VITE_CLERK_PUBLISHABLE_KEY=pk_test_your-key
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_your-key
VITE_POSTHOG_KEY=phc_your-key
VITE_POSTHOG_HOST=https://app.posthog.com
VITE_APP_URL=https://your-domain.com
VITE_API_URL=/api
```

### Get Vercel Tokens
```bash
# Install Vercel CLI
npm i -g vercel

# Login
vercel login

# Get token
vercel token create paypilot-ci

# Get org/project IDs
vercel inspect <deployment-url> --token=<token>
```

## 10. Configure Webhook URLs

After Vercel deployment, update webhook endpoints:

### Clerk Webhook
- URL: `https://your-domain.com/api/webhook/clerk`

### Stripe Webhook
- URL: `https://your-domain.com/api/webhook/stripe`

### Resend Webhook (optional)
- URL: `https://your-domain.com/api/webhook/resend`

## 11. Supabase Cron Job

Enable the reminder scheduler cron:
1. Go to Supabase Dashboard → Database → Extensions
2. Enable `pg_cron`
3. Run:
```sql
SELECT cron.schedule(
  'reminder-scheduler',
  '0 9 * * *', -- Daily at 9 AM UTC
  $$
  SELECT net.http_post(
    url := 'https://your-project.supabase.co/functions/v1/reminder-scheduler',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer ' || current_setting('supabase.service_role_key') || '"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
```

## 12. Verify Deployment

### Checklist
- [ ] Frontend loads at `https://your-domain.com`
- [ ] Clerk authentication works (sign up, sign in, org creation)
- [ ] Dashboard accessible after login
- [ ] Create client → Create invoice → Send invoice
- [ ] Stripe checkout works (test mode)
- [ ] Stripe webhook receives events
- [ ] Resend emails delivered
- [ ] PostHog events tracked
- [ ] Reminder scheduler runs (check Supabase logs)
- [ ] GitHub Actions CI/CD passes

## 13. Production Checklist

Before going live:
- [ ] Switch Stripe to live mode
- [ ] Update all `sk_test_` keys to `sk_live_`
- [ ] Update all `pk_test_` keys to `pk_live_`
- [ ] Verify domain in Resend
- [ ] Configure Clerk production instance
- [ ] Set up Supabase backups
- [ ] Configure error monitoring (Sentry)
- [ ] Set up uptime monitoring
- [ ] Review RLS policies
- [ ] Load test API endpoints

## Troubleshooting

### Common Issues

**Build fails on Vercel**
- Check Node.js version (20.x)
- Verify all environment variables are set
- Check for TypeScript errors locally: `npm run build`

**Clerk authentication not working**
- Verify `VITE_CLERK_PUBLISHABLE_KEY` is correct
- Check Clerk dashboard for allowed origins
- Ensure webhook secret matches

**Stripe webhook fails**
- Verify `STRIPE_WEBHOOK_SECRET` matches
- Check webhook endpoint is accessible
- Review Stripe dashboard for failed deliveries

**Supabase RLS blocking queries**
- Verify user has membership in organization
- Check JWT contains `org_id` claim
- Review RLS policies in migration 002

**Emails not sending**
- Verify `RESEND_API_KEY` is valid
- Check domain verification in Resend
- Review Resend dashboard for bounces

## Support

For issues, check:
- Vercel Function Logs
- Supabase Edge Function Logs
- Clerk Dashboard → Logs
- Stripe Dashboard → Webhooks
- Resend Dashboard → Logs
- GitHub Actions → Workflow runs