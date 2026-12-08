import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'
import bcrypt from 'bcryptjs'

const router = Router()

const updateBusinessSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  logoUrl: z.string().url().optional(),
  country: z.string().length(2).optional(),
  currency: z.string().length(3).optional(),
  timezone: z.string().optional(),
  businessType: z.enum(['FREELANCER', 'AGENCY', 'CONSULTANT', 'SMALL_BUSINESS', 'OTHER']).optional(),
  reminderTone: z.enum(['FRIENDLY', 'PROFESSIONAL', 'FIRM', 'FINAL_NOTICE']).optional(),
  emailSenderName: z.string().max(100).optional(),
  emailSenderAddress: z.string().email().optional(),
  defaultPaymentTerms: z.number().int().min(0).max(365).optional(),
})

const updateNotificationsSchema = z.object({
  emailReminders: z.boolean().optional(),
  emailPayments: z.boolean().optional(),
  emailWeeklyDigest: z.boolean().optional(),
  emailMarketing: z.boolean().optional(),
  inAppReminders: z.boolean().optional(),
  inAppPayments: z.boolean().optional(),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
})

// Get all settings
router.get('/', asyncHandler(async (req: AuthRequest, res) => {
  const org = req.organization!
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { notificationPreference: true },
  })

  res.json({
    business: {
      name: org.name,
      logoUrl: org.logoUrl,
      country: org.country,
      currency: org.currency,
      timezone: org.timezone,
      businessType: org.businessType,
      reminderTone: org.reminderTone,
      emailSenderName: org.emailSenderName,
      emailSenderAddress: org.emailSenderAddress,
      defaultPaymentTerms: org.defaultPaymentTerms,
    },
    notifications: user?.notificationPreference || {
      emailReminders: true,
      emailPayments: true,
      emailWeeklyDigest: true,
      emailMarketing: false,
      inAppReminders: true,
      inAppPayments: true,
    },
  })
}))

// Update business settings
router.patch('/business', asyncHandler(async (req: AuthRequest, res) => {
  const membership = await prisma.membership.findFirst({
    where: { userId: req.user!.id, organizationId: req.organization!.id },
  })

  if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
    throw new AppError(403, 'Insufficient permissions', 'FORBIDDEN')
  }

  const data = updateBusinessSchema.parse(req.body)

  const organization = await prisma.organization.update({
    where: { id: req.organization!.id },
    data,
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'BUSINESS_SETTINGS_UPDATED',
    entityType: 'Organization',
    entityId: organization.id,
    metadata: data,
  })

  res.json({ business: organization })
}))

// Update notification preferences
router.patch('/notifications', asyncHandler(async (req: AuthRequest, res) => {
  const data = updateNotificationsSchema.parse(req.body)

  const prefs = await prisma.notificationPreference.upsert({
    where: { userId: req.user!.id },
    update: data,
    create: { userId: req.user!.id, ...data },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'NOTIFICATION_PREFERENCES_UPDATED',
    entityType: 'NotificationPreference',
    entityId: prefs.id,
    metadata: data,
  })

  res.json({ notifications: prefs })
}))

// Change password
router.post('/change-password', asyncHandler(async (req: AuthRequest, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body)

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } })
  if (!user) {
    throw new AppError(404, 'User not found', 'NOT_FOUND')
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash)
  if (!valid) {
    throw new AppError(401, 'Current password is incorrect', 'INVALID_PASSWORD')
  }

  const passwordHash = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_ROUNDS || '12'))

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user.id,
  })

  res.json({ message: 'Password changed successfully' })
}))

// Delete account
router.delete('/account', asyncHandler(async (req: AuthRequest, res) => {
  const { password, confirmation } = z.object({
    password: z.string().min(1),
    confirmation: z.string().min(1),
  }).parse(req.body)

  if (confirmation !== 'DELETE') {
    throw new AppError(400, 'Please type DELETE to confirm', 'INVALID_CONFIRMATION')
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } })
  if (!user) {
    throw new AppError(404, 'User not found', 'NOT_FOUND')
  }

  const valid = await bcrypt.compare(password, user.passwordHash)
  if (!valid) {
    throw new AppError(401, 'Password is incorrect', 'INVALID_PASSWORD')
  }

  // Check if user is the only owner
  const ownerCount = await prisma.membership.count({
    where: { organizationId: req.organization!.id, role: 'OWNER', acceptedAt: { not: null } },
  })

  if (ownerCount === 1) {
    throw new AppError(400, 'Cannot delete the only owner. Transfer ownership first.', 'SOLE_OWNER')
  }

  // Remove membership
  await prisma.membership.deleteMany({
    where: { userId: user.id, organizationId: req.organization!.id },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'ACCOUNT_DELETED',
    entityType: 'User',
    entityId: user.id,
  })

  res.json({ message: 'Account deleted successfully' })
}))

// Get integrations status
router.get('/integrations', asyncHandler(async (req: AuthRequest, res) => {
  const org = req.organization!

  res.json({
    integrations: {
      stripe: {
        connected: !!org.stripeCustomerId,
        customerId: org.stripeCustomerId ? org.stripeCustomerId.substring(0, 10) + '...' : null,
      },
      email: {
        configured: !!process.env.RESEND_API_KEY,
        provider: 'Resend',
      },
      ai: {
        configured: !!process.env.OPENAI_API_KEY,
        provider: 'OpenAI',
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      },
    },
  })
}))

// Test email configuration
router.post('/integrations/email/test', asyncHandler(async (req: AuthRequest, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body)

  const { sendEmail } = await import('../services/email.js')

  const result = await sendEmail({
    to: email,
    subject: 'PayPilot Test Email',
    html: '<p>This is a test email from PayPilot. If you received this, your email configuration is working!</p>',
  })

  if (result) {
    res.json({ message: 'Test email sent successfully' })
  } else {
    throw new AppError(500, 'Failed to send test email', 'EMAIL_SEND_FAILED')
  }
}))

export default router