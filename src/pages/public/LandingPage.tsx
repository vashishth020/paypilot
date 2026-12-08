import { Link } from 'react-router-dom'
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersIcon,
  DocumentTextIcon,
  BellIcon,
  ChartBarIcon
} from '@heroicons/react/24/outline'

const features = [
  {
    icon: SparklesIcon,
    title: 'AI-Powered Reminders',
    description: 'Generate personalized payment reminder emails using AI with configurable tones: Friendly, Professional, Firm, and Final Notice.',
  },
  {
    icon: BellIcon,
    title: 'Automated Scheduling',
    description: 'Set up reminder sequences: 3 days before due, on due date, 3/7/14 days overdue. Fully customizable with business hours and timezone support.',
  },
  {
    icon: DocumentTextIcon,
    title: 'Invoice Management',
    description: 'Create, upload, and track invoices with PDF support. Record partial/full payments, track statuses, and manage payment terms.',
  },
  {
    icon: UsersIcon,
    title: 'Client Directory',
    description: 'Maintain a complete client database with contact info, billing addresses, payment history, and outstanding balances.',
  },
  {
    icon: ChartBarIcon,
    title: 'Analytics & Reports',
    description: 'Invoice aging reports, collection trends, average payment delay, client payment behavior, and monthly revenue tracking.',
  },
  {
    icon: ShieldCheckIcon,
    title: 'Secure Payments',
    description: 'Stripe Checkout integration for online payments with webhook verification. Manual payment recording for bank transfers.',
  },
]

const benefits = [
  'Reduce overdue invoices by up to 60%',
  'Save 10+ hours per month on follow-ups',
  'Maintain professional client relationships',
  'Get paid faster without awkward conversations',
  'Full audit trail for compliance',
]

export function LandingPage() {
  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 to-white py-20 lg:py-32">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 text-blue-700 text-sm font-medium mb-6">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
              New: AI Response Assistant now available
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-navy-900 tracking-tight mb-6">
              Get Paid Faster.{' '}
              <span className="text-blue-600">Without Chasing Clients.</span>
            </h1>

            <p className="text-lg sm:text-xl text-navy-600 mb-10 max-w-2xl mx-auto">
              Your AI-powered assistant for invoice reminders, payment tracking, and effortless collections.
              Automate follow-ups, get paid on time, and focus on growing your business.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-16">
              <Link to="/register" className="btn-primary btn-lg w-full sm:w-auto">
                Start Free Trial
                <ArrowRightIcon className="w-5 h-5" aria-hidden="true" />
              </Link>
              <Link to="/demo" className="btn-secondary btn-lg w-full sm:w-auto">
                Try Demo Workspace
              </Link>
              <Link to="#features" className="btn-ghost btn-lg w-full sm:w-auto">
                See How It Works
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-navy-500">
              <span className="flex items-center gap-1">
                <CheckCircleIcon className="w-4 h-4 text-success-500" aria-hidden="true" />
                14-day free trial
              </span>
              <span className="flex items-center gap-1">
                <CheckCircleIcon className="w-4 h-4 text-success-500" aria-hidden="true" />
                No credit card required
              </span>
              <span className="flex items-center gap-1">
                <CheckCircleIcon className="w-4 h-4 text-success-500" aria-hidden="true" />
                Cancel anytime
              </span>
            </div>
          </div>
        </div>

        {/* Decorative elements */}
        <div className="absolute top-0 right-0 w-1/2 h-full overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute top-20 right-10 w-72 h-72 bg-blue-100/50 rounded-full blur-3xl" />
          <div className="absolute bottom-20 left-10 w-96 h-96 bg-violet-100/50 rounded-full blur-3xl" />
        </div>
      </section>

      {/* Benefits Bar */}
      <section className="py-16 bg-white border-y border-navy-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-8 text-center">
            {benefits.map((benefit, index) => (
              <div key={index} className="px-4">
                <CheckCircleIcon className="w-6 h-6 text-success-500 mx-auto mb-3" aria-hidden="true" />
                <p className="text-navy-700 font-medium">{benefit}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-20 lg:py-32 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 mb-4">
              Everything you need to collect payments
            </h2>
            <p className="text-navy-600 text-lg">
              Powerful features designed for freelancers, agencies, and small businesses.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature) => (
              <article key={feature.title} className="card p-6 hover:shadow-card-hover transition-shadow">
                <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center mb-4">
                  <feature.icon className="w-6 h-6 text-blue-600" aria-hidden="true" />
                </div>
                <h3 className="text-xl font-semibold text-navy-900 mb-2">{feature.title}</h3>
                <p className="text-navy-600">{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 lg:py-32 bg-navy-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 mb-4">
              How it works
            </h2>
            <p className="text-navy-600 text-lg">
              Set up in minutes, start collecting payments automatically.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                step: '01',
                title: 'Connect & Configure',
                description: 'Sign up, add your business details, connect Stripe for payments, and set your reminder preferences.',
              },
              {
                step: '02',
                title: 'Add Clients & Invoices',
                description: 'Import clients or add manually. Create invoices from scratch or upload PDFs. Set due dates and payment terms.',
              },
              {
                step: '03',
                title: 'Automate & Collect',
                description: 'AI generates personalized reminders. Schedule automatic follow-ups. Track payments in real-time dashboard.',
              },
            ].map((item) => (
              <div key={item.step} className="relative">
                <div className="absolute left-1/2 -translate-x-1/2 top-0 w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center text-xl font-bold">
                  {item.step}
                </div>
                <div className="card p-6 pt-16">
                  <h3 className="text-xl font-semibold text-navy-900 mb-2">{item.title}</h3>
                  <p className="text-navy-600">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-20 lg:py-32 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 mb-4">
              Trusted by businesses worldwide
            </h2>
            <p className="text-navy-600 text-lg">
              See what our customers have to say about PayPilot.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                quote: "PayPilot cut our overdue invoices by 65% in the first month. The AI reminders sound professional and our clients actually respond.",
                author: "Sarah Chen",
                role: "Founder, Creative Agency",
                initials: "SC",
              },
              {
                quote: "Finally, a tool that handles the awkward payment conversations for me. The automated scheduling saves me hours every week.",
                author: "Marcus Johnson",
                role: "Freelance Consultant",
                initials: "MJ",
              },
              {
                quote: "The analytics helped us identify which clients consistently pay late. We adjusted our terms and improved cash flow significantly.",
                author: "Emily Rodriguez",
                role: "Operations Manager, Tech Startup",
                initials: "ER",
              },
            ].map((testimonial, index) => (
              <article key={index} className="card p-6">
                <div className="flex gap-1 mb-4" aria-label="5 star rating">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className="w-5 h-5 text-warning-500" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-navy-700 mb-6 italic">"{testimonial.quote}"</p>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-semibold">
                    {testimonial.initials}
                  </div>
                  <div>
                    <p className="font-medium text-navy-900">{testimonial.author}</p>
                    <p className="text-sm text-navy-500">{testimonial.role}</p>
                  </div>
                </div>
                <p className="text-xs text-navy-400 mt-4">* Sample testimonial for demonstration</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-20 lg:py-32 bg-navy-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 mb-4">
              Simple, transparent pricing
            </h2>
            <p className="text-navy-600 text-lg">
              Choose the plan that fits your business. All plans include a 14-day free trial.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {[
              {
                name: 'Starter',
                price: '$19',
                period: '/month',
                description: 'Perfect for freelancers getting started',
                features: [
                  'Up to 50 invoices/month',
                  'Up to 100 clients',
                  'Basic reminder automation',
                  'Email tracking & delivery logs',
                  'Payment recording (manual)',
                  'Basic analytics dashboard',
                  '1 team member',
                ],
                cta: 'Start Free Trial',
                popular: false,
              },
              {
                name: 'Professional',
                price: '$49',
                period: '/month',
                description: 'For growing businesses needing AI power',
                features: [
                  'Up to 500 invoices/month',
                  'Up to 500 clients',
                  'AI-powered reminder generation',
                  'Advanced reminder schedules',
                  'Advanced analytics & reports',
                  'Client payment history',
                  '5 team members',
                  'Priority email support',
                ],
                cta: 'Start Free Trial',
                popular: true,
              },
              {
                name: 'Business',
                price: '$99',
                period: '/month',
                description: 'For teams needing advanced features',
                features: [
                  'Up to 5,000 invoices/month',
                  'Up to 5,000 clients',
                  'AI response assistant',
                  'Custom reminder templates',
                  'Advanced reporting & exports',
                  'Team collaboration tools',
                  '20 team members',
                  'Dedicated support',
                  'API access',
                ],
                cta: 'Contact Sales',
                popular: false,
              },
            ].map((plan) => (
              <article
                key={plan.name}
                className={`card p-6 relative ${plan.popular ? 'ring-2 ring-blue-500' : ''}`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-blue-600 text-white text-xs font-medium rounded-full">
                    Most Popular
                  </div>
                )}

                <div className="mb-6">
                  <h3 className="text-lg font-semibold text-navy-900">{plan.name}</h3>
                  <p className="text-navy-500 text-sm mt-1">{plan.description}</p>
                </div>

                <div className="mb-6">
                  <span className="text-4xl font-bold text-navy-900">{plan.price}</span>
                  <span className="text-navy-500">{plan.period}</span>
                </div>

                <ul className="space-y-3 mb-8" role="list">
                  {plan.features.map((feature, index) => (
                    <li key={index} className="flex items-start gap-3">
                      <CheckCircleIcon className="w-5 h-5 text-success-500 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="text-navy-700 text-sm">{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  to="/register"
                  className={`btn w-full ${plan.popular ? 'btn-primary' : 'btn-secondary'}`}
                >
                  {plan.cta}
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-20 lg:py-32 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 mb-4">
              Frequently asked questions
            </h2>
          </div>

          <dl className="space-y-4">
            {[
              {
                question: 'Can I try PayPilot before committing?',
                answer: 'Yes! All plans come with a 14-day free trial. No credit card required to start. You can explore all features before deciding.',
              },
              {
                question: 'How does the AI reminder generation work?',
                answer: 'Our AI analyzes your invoice details, client information, and overdue status to generate personalized reminder emails. You can choose from four tones (Friendly, Professional, Firm, Final Notice) and edit any message before sending.',
              },
              {
                question: 'What payment methods are supported?',
                answer: 'We integrate with Stripe for credit card, ACH, and other online payments. You can also manually record bank transfers, cash, checks, and wire transfers.',
              },
              {
                question: 'Is my data secure?',
                answer: 'Yes. We use bank-level encryption, secure HTTPS connections, and follow privacy-by-design principles. Your data is isolated per organization and never shared.',
              },
              {
                question: 'Can I cancel my subscription anytime?',
                answer: 'Absolutely. You can cancel at any time from your billing settings. Your access continues until the end of your billing period.',
              },
              {
                question: 'Do you offer discounts for annual billing?',
                answer: 'Yes! Annual plans receive a 20% discount. You can switch to annual billing from your subscription settings after starting your trial.',
              },
            ].map((faq, index) => (
              <div key={index} className="card p-6">
                <dt className="font-medium text-navy-900 mb-2">{faq.question}</dt>
                <dd className="text-navy-600">{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 lg:py-32 bg-blue-600">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
            Ready to get paid faster?
          </h2>
          <p className="text-blue-100 text-lg mb-8 max-w-2xl mx-auto">
            Join thousands of businesses automating their invoice collections. Start your free trial today.
          </p>
          <Link to="/register" className="btn btn-lg bg-white text-blue-600 hover:bg-blue-50">
            Start Free Trial
            <ArrowRightIcon className="w-5 h-5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  )
}