# PayPilot - AI-Powered Invoice Collection Platform

Modern SaaS application for freelancers, agencies, and small businesses to automate invoice reminders and payment collection.

## 🏗 Architecture

| Layer | Technology |
|-------|------------|
| **Frontend** | React 18 + Vite + TypeScript |
| **Styling** | Tailwind CSS |
| **Database** | Supabase (PostgreSQL) |
| **Authentication** | Clerk |
| **Payments** | Stripe |
| **Email** | Resend |
| **Analytics** | PostHog |
| **Deployment** | Vercel |
| **DNS** | Cloudflare |
| **Version Control** | GitHub |

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- npm 9+
- Git
- Accounts on: Supabase, Clerk, Stripe, Resend, PostHog, Vercel, Cloudflare

### 1. Clone & Install

```bash
git clone https://github.com/yourusername/paypilot.git
cd paypilot
npm install
```

### 2. Environment Setup

```bash
cp .env.example .env.local
```

Fill in all required values in `.env.local` (see [Environment Variables](#environment-variables)).

### 3. Database Setup (Supabase)

```bash
# Install Supabase CLI
npm install -g supabase

# Login to Supabase
supabase login

# Link to your project
supabase link --project-ref YOUR_PROJECT_REF

# Push migrations
supabase db push

# Deploy Edge Functions
supabase functions deploy
```

### 4. Start Development

```bash
npm run dev
```

Open http://localhost:5173

## 🔧 Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key | ✅ |
| `CLERK_SECRET_KEY` | Clerk secret key | ✅ |
| `CLERK_WEBHOOK_SECRET` | Clerk webhook signing secret | ✅ |
| `VITE_SUPABASE_URL` | Supabase project URL | ✅ |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key | ✅ |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key | ✅ |
| `STRIPE_SECRET_KEY` | Stripe secret key | ✅ |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook secret | ✅ |
| `RESEND_API_KEY` | Resend API key | ✅ |
| `RESEND_WEBHOOK_SECRET` | Resend webhook secret | ✅ |
| `VITE_POSTHOG_KEY` | PostHog project key | ✅ |
| `VITE_POSTHOG_HOST` | PostHog host (default: app.posthog.com) | ✅ |
| `OPENAI_API_KEY` | OpenAI API key for AI features | ✅ |
| `VITE_APP_URL` | Application URL | ✅ |

## 📦 Project Structure

```
paypilot/
├── .github/workflows/       # CI/CD pipelines
├── api/                     # Vercel API routes (webhooks, checkout)
├── public/                  # Static assets
├── src/
│   ├── components/          # React components
│   ├── contexts/            # React contexts (Auth)
│   ├── hooks/               # Custom hooks
│   ├── lib/                 # Utilities, API clients
│   ├── pages/               # Page components
│   ├── layouts/             # Layout components
│   ├── styles/              # Global styles
│   └── types/               # TypeScript types
├── supabase/
│   ├── migrations/          # Database migrations
│   ├── functions/           # Edge functions (Deno)
│   │   ├── clerk-webhook/   # Clerk user/org sync
│   │   ├── stripe-webhook/  # Stripe event processing
│   │   ├── resend-webhook/  # Email delivery tracking
│   │   ├── reminder-scheduler/ # Automated reminders
│   │   ├── ai-generate-reminder/ # AI reminder generation
│   │   ├── ai-classify-response/ # AI response classification
│   │   └── ai-generate-reply/    # AI reply suggestions
│   ├── config.toml          # Supabase config
│   └── seed.sql             # Demo seed data
├── vercel.json              # Vercel deployment config
├── package.json
├── tsconfig.json
├── tailwind.config.js
└── vite.config.ts
```

## 🔐 Authentication Flow (Clerk)

1. User signs up/in via Clerk (email, Google, GitHub, Microsoft)
2. Clerk webhook creates/updates user in Supabase
3. Organization created in Supabase with RLS policies
4. Session managed by Clerk (JWT in HttpOnly cookie)
5. Supabase validates Clerk JWT via JWKS for RLS

## 💳 Payment Flow (Stripe)

### Subscriptions
1. User selects plan → Create Checkout Session
2. User completes payment on Stripe Checkout
3. `checkout.session.completed` webhook → Create subscription in Supabase
4. `customer.subscription.updated` webhook → Sync status changes

### Invoice Payments
1. Client clicks "Pay Now" → Create Checkout Session
2. Client pays on Stripe Checkout
3. `checkout.session.completed` webhook → Record payment, update invoice

## 📧 Email Flow (Resend)

1. Application calls Resend API to send email
2. Email logged in Supabase with `QUEUED` status
3. Resend webhook updates status: `SENT` → `DELIVERED` → `OPENED`/`CLICKED`
4. Bounces/complaints tracked for deliverability

## 🤖 AI Features (OpenAI)

- **Reminder Generation**: Personalized emails based on invoice data, client info, tone
- **Response Classification**: Categorize client replies (promise, dispute, extension, etc.)
- **Reply Suggestions**: Generate contextual responses for each classification

## 📊 Analytics (PostHog)

- Automatic pageview tracking
- Custom events for all key actions
- Feature flags for gradual rollouts
- Session replay for debugging
- Cohort analysis for retention

## 🚀 Deployment

### Vercel (Automatic via GitHub Actions)

1. Connect repository to Vercel
2. Add environment variables in Vercel dashboard
3. Deploy on push to main

### Supabase Edge Functions

```bash
supabase functions deploy
```

### Cloudflare DNS

1. Add domain to Cloudflare
2. Configure DNS records:
   - `A` @ → Vercel IP (76.76.21.21)
   - `CNAME` www → cname.vercel-dns.com
3. Enable Proxy (orange cloud) for CDN/WAF

## 🧪 Testing

```bash
# Run tests
npm run test

# Run tests with coverage
npm run test -- --coverage

# Type checking
npm run typecheck

# Linting
npm run lint

# Format check
npm run format:check
```

## 📝 Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Build for production |
| `npm run preview` | Preview production build |
| `npm run lint` | Run ESLint |
| `npm run format` | Format with Prettier |
| `npm run typecheck` | TypeScript check |
| `npm run test` | Run Vitest |
| `npm run db:push` | Push Supabase migrations |
| `npm run db:reset` | Reset local database |
| `npm run functions:deploy` | Deploy Supabase Edge Functions |

## 🔒 Security

- **Row Level Security (RLS)** on all Supabase tables
- **Clerk JWT validation** for API access
- **Stripe webhook signature verification**
- **Resend webhook signature verification**
- **CSP headers** via Vercel
- **Rate limiting** on API routes
- **Input validation** with Zod

## 📚 Key Features

- **Dashboard**: Real-time metrics, charts, aging reports
- **Clients**: CRUD, search, payment history, balances
- **Invoices**: Full lifecycle, PDF, Stripe payments, line items
- **Payments**: Manual + Stripe, tracking, reconciliation
- **Reminders**: Automated rules, scheduling, tone customization
- **AI Assistant**: Generate reminders, classify replies, suggest responses
- **Subscription Billing**: 3 tiers, Stripe Checkout/Portal
- **Settings**: Business profile, notifications, integrations
- **Demo Mode**: Instant workspace with sample data

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📄 License

MIT License - see LICENSE file for details.

## 🆘 Support

- Documentation: https://docs.paypilot.app
- Email: support@paypilot.app
- Discord: https://discord.gg/paypilot