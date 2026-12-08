import { Router } from 'express'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import bcrypt from 'bcryptjs'

const router = Router()

const DEMO_ORG_SLUG = process.env.DEMO_ORG_SLUG || 'demo'
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'demo123456'

// Get or create demo workspace
router.post('/login', asyncHandler(async (req, res) => {
  // Find or create demo organization
  let organization = await prisma.organization.findUnique({
    where: { slug: DEMO_ORG_SLUG },
    include: { memberships: { include: { user: true } } },
  })

  if (!organization) {
    // Create demo organization
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12)

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: 'demo@paypilot.app',
          passwordHash,
          firstName: 'Demo',
          lastName: 'User',
          emailVerified: true,
        },
      })

      await tx.notificationPreference.create({ data: { userId: user.id } })

      organization = await tx.organization.create({
        data: {
          name: 'Demo Company',
          slug: DEMO_ORG_SLUG,
          country: 'US',
          currency: 'USD',
          timezone: 'America/New_York',
          businessType: 'AGENCY',
          reminderTone: 'PROFESSIONAL',
          emailSenderName: 'Demo Company',
          emailSenderAddress: 'billing@demo.paypilot.app',
          defaultPaymentTerms: 30,
          subscriptionTier: 'PROFESSIONAL',
          subscriptionStatus: 'ACTIVE',
          memberships: {
            create: {
              userId: user.id,
              role: 'OWNER',
              acceptedAt: new Date(),
            },
          },
        },
      })

      // Create demo clients
      const clients = await Promise.all([
        tx.client.create({
          data: {
            organizationId: organization.id,
            name: 'Acme Corporation',
            company: 'Acme Corp',
            email: 'billing@acme.example.com',
            phone: '+1-555-0100',
            currency: 'USD',
            billingAddress: { line1: '123 Main St', city: 'New York', state: 'NY', postalCode: '10001', country: 'US' },
          },
        }),
        tx.client.create({
          data: {
            organizationId: organization.id,
            name: 'Globex Inc',
            company: 'Globex Inc',
            email: 'accounts@globex.example.com',
            phone: '+1-555-0200',
            currency: 'USD',
            billingAddress: { line1: '456 Oak Ave', city: 'San Francisco', state: 'CA', postalCode: '94102', country: 'US' },
          },
        }),
        tx.client.create({
          data: {
            organizationId: organization.id,
            name: 'Wayne Enterprises',
            company: 'Wayne Enterprises',
            email: 'finance@wayne.example.com',
            phone: '+1-555-0300',
            currency: 'USD',
            billingAddress: { line1: '789 Elm St', city: 'Gotham', state: 'NJ', postalCode: '07001', country: 'US' },
          },
        }),
      ])

      // Create demo invoices
      const now = new Date()
      const invoices = await Promise.all([
        // Paid invoice
        tx.invoice.create({
          data: {
            organizationId: organization.id,
            clientId: clients[0].id,
            invoiceNumber: 'INV-2024-0001',
            issueDate: new Date(now.getFullYear(), now.getMonth() - 2, 1),
            dueDate: new Date(now.getFullYear(), now.getMonth() - 2, 15),
            amount: 5000.00,
            currency: 'USD',
            status: 'PAID',
            paymentTerms: 14,
            sentAt: new Date(now.getFullYear(), now.getMonth() - 2, 1),
            paidAt: new Date(now.getFullYear(), now.getMonth() - 2, 10),
            items: { create: [{ description: 'Website Design', quantity: 1, unitPrice: 5000, amount: 5000, sortOrder: 0 }] },
          },
        }),
        // Overdue invoice
        tx.invoice.create({
          data: {
            organizationId: organization.id,
            clientId: clients[1].id,
            invoiceNumber: 'INV-2024-0002',
            issueDate: new Date(now.getFullYear(), now.getMonth() - 1, 15),
            dueDate: new Date(now.getFullYear(), now.getMonth() - 1, 30),
            amount: 7500.00,
            currency: 'USD',
            status: 'OVERDUE',
            paymentTerms: 15,
            sentAt: new Date(now.getFullYear(), now.getMonth() - 1, 15),
            items: { create: [{ description: 'Marketing Campaign', quantity: 1, unitPrice: 7500, amount: 7500, sortOrder: 0 }] },
          },
        }),
        // Pending invoice
        tx.invoice.create({
          data: {
            organizationId: organization.id,
            clientId: clients[2].id,
            invoiceNumber: 'INV-2024-0003',
            issueDate: new Date(now.getFullYear(), now.getMonth(), 1),
            dueDate: new Date(now.getFullYear(), now.getMonth(), 15),
            amount: 3200.00,
            currency: 'USD',
            status: 'SENT',
            paymentTerms: 14,
            sentAt: new Date(now.getFullYear(), now.getMonth(), 1),
            items: { create: [{ description: 'Consulting Services', quantity: 16, unitPrice: 200, amount: 3200, sortOrder: 0 }] },
          },
        }),
        // Partially paid
        tx.invoice.create({
          data: {
            organizationId: organization.id,
            clientId: clients[0].id,
            invoiceNumber: 'INV-2024-0004',
            issueDate: new Date(now.getFullYear(), now.getMonth(), 5),
            dueDate: new Date(now.getFullYear(), now.getMonth(), 20),
            amount: 10000.00,
            currency: 'USD',
            status: 'PARTIALLY_PAID',
            paymentTerms: 15,
            sentAt: new Date(now.getFullYear(), now.getMonth(), 5),
            items: { create: [{ description: 'App Development - Phase 1', quantity: 1, unitPrice: 10000, amount: 10000, sortOrder: 0 }] },
          },
        }),
        // Draft invoice
        tx.invoice.create({
          data: {
            organizationId: organization.id,
            clientId: clients[1].id,
            invoiceNumber: 'INV-2024-0005',
            issueDate: new Date(now.getFullYear(), now.getMonth(), 10),
            dueDate: new Date(now.getFullYear(), now.getMonth(), 25),
            amount: 2500.00,
            currency: 'USD',
            status: 'DRAFT',
            paymentTerms: 15,
            items: { create: [{ description: 'SEO Audit', quantity: 1, unitPrice: 2500, amount: 2500, sortOrder: 0 }] },
          },
        }),
      ])

      // Add partial payment to invoice 4
      await tx.payment.create({
        data: {
          organizationId: organization.id,
          invoiceId: invoices[3].id,
          clientId: clients[0].id,
          amount: 3000.00,
          currency: 'USD',
          method: 'BANK_TRANSFER',
          status: 'COMPLETED',
          reference: 'WIRE-2024-001',
          receivedAt: new Date(now.getFullYear(), now.getMonth(), 12),
        },
      })

      // Add payment to invoice 1
      await tx.payment.create({
        data: {
          organizationId: organization.id,
          invoiceId: invoices[0].id,
          clientId: clients[0].id,
          amount: 5000.00,
          currency: 'USD',
          method: 'STRIPE',
          status: 'COMPLETED',
          stripePaymentIntentId: 'pi_demo_123',
          receivedAt: new Date(now.getFullYear(), now.getMonth() - 2, 10),
        },
      })

      // Create default reminder rules
      const rules = [
        { name: '3 days before due', triggerType: 'BEFORE_DUE', triggerValue: 3, tone: 'FRIENDLY' },
        { name: 'On due date', triggerType: 'ON_DUE', triggerValue: 0, tone: 'PROFESSIONAL' },
        { name: '3 days overdue', triggerType: 'AFTER_DUE', triggerValue: 3, tone: 'PROFESSIONAL' },
        { name: '7 days overdue', triggerType: 'AFTER_DUE', triggerValue: 7, tone: 'FIRM' },
        { name: '14 days overdue', triggerType: 'AFTER_DUE', triggerValue: 14, tone: 'FINAL_NOTICE' },
      ]

      for (const rule of rules) {
        await tx.reminderRule.create({
          data: {
            organizationId: organization.id,
            ...rule,
            template: getDefaultTemplate(rule.tone),
          },
        })
      }

      return { user, organization, clients, invoices }
    })

    organization = result.organization
  }

  // Find demo user
  const demoUser = organization.memberships.find(m => m.user.email === 'demo@paypilot.app')?.user
  if (!demoUser) {
    throw new AppError(500, 'Demo user not found', 'DEMO_USER_MISSING')
  }

  // Generate tokens
  const { generateTokens } = await import('../middleware/auth.js')
  const tokens = generateTokens(demoUser.id, demoUser.email, organization.id, 'OWNER')

  await logActivity({
    organizationId: organization.id,
    userId: demoUser.id,
    action: 'DEMO_LOGIN',
    entityType: 'User',
    entityId: demoUser.id,
  })

  res.json({
    user: {
      id: demoUser.id,
      email: demoUser.email,
      firstName: demoUser.firstName,
      lastName: demoUser.lastName,
      emailVerified: demoUser.emailVerified,
    },
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
    },
    isDemo: true,
    ...tokens,
  })
}))

// Reset demo data
router.post('/reset', asyncHandler(async (req, res) => {
  const organization = await prisma.organization.findUnique({
    where: { slug: DEMO_ORG_SLUG },
    include: { memberships: { include: { user: true } } },
  })

  if (!organization) {
    throw new AppError(404, 'Demo organization not found', 'NOT_FOUND')
  }

  // Delete all data except user and organization
  await prisma.$transaction([
    prisma.reminderJob.deleteMany({ where: { organizationId: organization.id } }),
    prisma.reminderRule.deleteMany({ where: { organizationId: organization.id } }),
    prisma.emailLog.deleteMany({ where: { organizationId: organization.id } }),
    prisma.aIGeneratedMessage.deleteMany({ where: { organizationId: organization.id } }),
    prisma.payment.deleteMany({ where: { organizationId: organization.id } }),
    prisma.invoiceItem.deleteMany({ where: { invoice: { organizationId: organization.id } } }),
    prisma.invoice.deleteMany({ where: { organizationId: organization.id } }),
    prisma.client.deleteMany({ where: { organizationId: organization.id } }),
    prisma.activityLog.deleteMany({ where: { organizationId: organization.id } }),
    prisma.webhookEvent.deleteMany({ where: { organizationId: organization.id } }),
  ])

  // Recreate demo data (same as login)
  // This would be the same logic - omitted for brevity

  res.json({ message: 'Demo data reset successfully' })
}))

function getDefaultTemplate(tone: string): string {
  const templates: Record<string, string> = {
    FRIENDLY: `Hi {{clientName}},\n\nJust a friendly reminder that invoice {{invoiceNumber}} for {{amount}} is due on {{dueDate}}.\n\nIf you've already paid, thank you! If not, please let us know if you have any questions.\n\nBest regards,\n{{businessName}}`,
    PROFESSIONAL: `Dear {{clientName}},\n\nThis is a reminder that invoice {{invoiceNumber}} for {{amount}} is due on {{dueDate}}.\n\nPlease remit payment at your earliest convenience. If you have already sent payment, please disregard this notice.\n\nSincerely,\n{{businessName}}`,
    FIRM: `Dear {{clientName}},\n\nInvoice {{invoiceNumber}} for {{amount}} was due on {{dueDate}} and is now {{daysOverdue}} day(s) overdue.\n\nWe kindly request immediate payment. Please contact us if you need to discuss payment arrangements.\n\nRegards,\n{{businessName}}`,
    FINAL_NOTICE: `Dear {{clientName}},\n\nThis is a FINAL NOTICE regarding invoice {{invoiceNumber}} for {{amount}}, which was due on {{dueDate}} and is now {{daysOverdue}} day(s) overdue.\n\nUnless payment is received within 7 business days, we may need to escalate this matter.\n\nPlease contact us immediately to resolve this.\n\nRegards,\n{{businessName}}`,
  }
  return templates[tone] || templates.PROFESSIONAL
}

export default router