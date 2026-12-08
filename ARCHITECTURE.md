# PayPilot - Architecture Overview

## Tech Stack (Updated)

| Layer | Technology | Purpose |
|-------|------------|---------|
| **Frontend** | React 18 + Vite + TypeScript | SPA with modern tooling |
| **Styling** | Tailwind CSS | Utility-first CSS framework |
| **Database** | **Supabase (PostgreSQL)** | Managed Postgres with real-time, auth, storage |
| **Authentication** | **Clerk** | Complete auth solution (SSO, MFA, user management) |
| **Payments** | **Stripe** | Subscriptions, Checkout, Portal, Webhooks |
| **Email** | **Resend** | Transactional emails with webhooks |
| **Analytics** | **PostHog** | Product analytics, feature flags, session replay |
| **Deployment** | **Vercel** | Edge deployment, serverless functions |
| **DNS** | **Cloudflare** | DNS management, CDN, WAF |
| **Version Control** | **GitHub** | Source control, CI/CD |

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        Cloudflare DNS                             │
│  paypilot.app  →  Vercel (Edge)  →  Supabase (PostgreSQL)        │
└─────────────────────────────────────────────────────────────────┘
                              │
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
    ┌───────────┐      ┌───────────┐       ┌───────────┐
    │   Clerk   │      │  Stripe   │       │  Resend   │
    │  (Auth)   │      │(Payments) │       │ (Emails)  │
    └───────────┘      └───────────┘       └───────────┘
                              │
                              ▼
                        ┌───────────┐
                        │  PostHog  │
                        │(Analytics)│
                        └───────────┘
```

## Project Structure (Supabase + Vercel)

```
paypilot/
├── .github/workflows/        # CI/CD pipelines
├── public/                   # Static assets
├── src/
│   ├── components/           # React components
│   ├── contexts/             # React contexts (Auth, etc.)
│   ├── hooks/                # Custom hooks
│   ├── lib/                  # Utilities, API clients
│   ├── pages/                # Page components
│   ├── layouts/              # Layout components
│   ├── styles/               # Global styles
│   └── types/                # TypeScript types
├── supabase/
│   ├── migrations/           # Database migrations
│   ├── functions/            # Edge functions (Deno)
│   ├── config.toml           # Supabase config
│   └── seed.sql              # Seed data for demo
├── vercel.json               # Vercel deployment config
├── clerk.json                # Clerk configuration
├── posthog.json              # PostHog configuration
├── package.json
├── tsconfig.json
├── tailwind.config.js
└── vite.config.ts
```

## Database Schema (Supabase/PostgreSQL)

Using native PostgreSQL types:
- Enums for all categorical data
- `numeric(12,2)` for monetary values
- `jsonb` for flexible metadata
- Row Level Security (RLS) for multi-tenancy
- Triggers for `updated_at` timestamps

## Authentication Flow (Clerk)

1. User signs up/in via Clerk (email, Google, GitHub, Microsoft)
2. Clerk creates user in Supabase via webhook
3. Organization created in Supabase with RLS policies
4. Session managed by Clerk (JWT in HttpOnly cookie)
5. Supabase validates Clerk JWT via JWKS

## Deployment Pipeline

```
GitHub Push → GitHub Actions → 
  1. TypeScript check
  2. Lint + Format
  3. Unit tests
  4. Build (Vite)
  5. Deploy to Vercel Preview
  6. (main branch) → Deploy to Vercel Production
```

## Environment Variables

### Vercel (Production)
```
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
CLERK_WEBHOOK_SECRET=

# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Stripe
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=

# Resend
RESEND_API_KEY=
RESEND_WEBHOOK_SECRET=

# PostHog
NEXT_PUBLIC_POSTHOG_KEY=
NEXT_PUBLIC_POSTHOG_HOST=

# App
NEXT_PUBLIC_APP_URL=https://paypilot.app
```

### Local Development (`.env.local`)
Same keys but with development/test values.