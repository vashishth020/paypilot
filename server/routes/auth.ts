import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '../index.js'
import { generateTokens, verifyRefreshToken } from '../middleware/auth.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/email.js'
import { logActivity } from '../services/activity.js'

const router = Router()

// Validation schemas
const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  organizationName: z.string().min(1).max(100).optional(),
})

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
})

const forgotPasswordSchema = z.object({
  email: z.string().email(),
})

const resetPasswordSchema = z.object({
  token: z.string(),
  password: z.string().min(8).max(128),
})

const verifyEmailSchema = z.object({
  token: z.string(),
})

const refreshTokenSchema = z.object({
  refreshToken: z.string(),
})

// Register
router.post('/register', asyncHandler(async (req, res) => {
  const data = registerSchema.parse(req.body)

  // Check if user exists
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email.toLowerCase() },
  })

  if (existingUser) {
    throw new AppError(409, 'Email already registered', 'EMAIL_EXISTS')
  }

  // Hash password
  const passwordHash = await bcrypt.hash(data.password, parseInt(process.env.BCRYPT_ROUNDS || '12'))

  // Create user and organization in transaction
  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: data.email.toLowerCase(),
        passwordHash,
        firstName: data.firstName,
        lastName: data.lastName,
        emailVerifyToken: crypto.randomUUID(),
        emailVerifyExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    })

    const orgName = data.organizationName || `${data.firstName}'s Business`
    const slug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

    // Ensure unique slug
    let finalSlug = slug
    let counter = 1
    while (await tx.organization.findUnique({ where: { slug: finalSlug } })) {
      finalSlug = `${slug}-${counter++}`
    }

    const organization = await tx.organization.create({
      data: {
        name: orgName,
        slug: finalSlug,
        memberships: {
          create: {
            userId: user.id,
            role: 'OWNER',
            acceptedAt: new Date(),
          },
        },
      },
    })

    // Create default notification preferences
    await tx.notificationPreference.create({
      data: { userId: user.id },
    })

    // Create default reminder rules
    await createDefaultReminderRules(tx, organization.id)

    return { user, organization }
  })

  // Send verification email
  await sendVerificationEmail(result.user.email, result.user.emailVerifyToken!)

  // Generate tokens
  const tokens = generateTokens(
    result.user.id,
    result.user.email,
    result.organization.id,
    'OWNER'
  )

  await logActivity({
    organizationId: result.organization.id,
    userId: result.user.id,
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: result.user.id,
  })

  res.status(201).json({
    user: {
      id: result.user.id,
      email: result.user.email,
      firstName: result.user.firstName,
      lastName: result.user.lastName,
      emailVerified: result.user.emailVerified,
    },
    organization: {
      id: result.organization.id,
      name: result.organization.name,
      slug: result.organization.slug,
    },
    ...tokens,
  })
}))

// Login
router.post('/login', asyncHandler(async (req, res) => {
  const data = loginSchema.parse(req.body)

  const user = await prisma.user.findUnique({
    where: { email: data.email.toLowerCase() },
    include: {
      memberships: {
        where: { acceptedAt: { not: null } },
        include: { organization: true },
      },
    },
  })

  if (!user) {
    throw new AppError(401, 'Invalid credentials', 'INVALID_CREDENTIALS')
  }

  const validPassword = await bcrypt.compare(data.password, user.passwordHash)
  if (!validPassword) {
    throw new AppError(401, 'Invalid credentials', 'INVALID_CREDENTIALS')
  }

  if (user.memberships.length === 0) {
    throw new AppError(403, 'No organization access', 'NO_ORGANIZATION')
  }

  // Use first active membership (in real app, might want to let user choose)
  const membership = user.memberships[0]

  // Update last login
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  })

  const tokens = generateTokens(
    user.id,
    user.email,
    membership.organizationId,
    membership.role
  )

  await logActivity({
    organizationId: membership.organizationId,
    userId: user.id,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  })

  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      emailVerified: user.emailVerified,
    },
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
    },
    ...tokens,
  })
}))

// Refresh token
router.post('/refresh', asyncHandler(async (req, res) => {
  const { refreshToken } = refreshTokenSchema.parse(req.body)

  let decoded: any
  try {
    decoded = verifyRefreshToken(refreshToken)
  } catch {
    throw new AppError(401, 'Invalid refresh token', 'INVALID_REFRESH_TOKEN')
  }

  if (decoded.type !== 'refresh') {
    throw new AppError(401, 'Invalid token type', 'INVALID_TOKEN_TYPE')
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    include: {
      memberships: {
        where: { acceptedAt: { not: null } },
        include: { organization: true },
      },
    },
  })

  if (!user || user.memberships.length === 0) {
    throw new AppError(401, 'User not found', 'USER_NOT_FOUND')
  }

  const membership = user.memberships[0]
  const tokens = generateTokens(user.id, user.email, membership.organizationId, membership.role)

  res.json(tokens)
}))

// Forgot password
router.post('/forgot-password', asyncHandler(async (req, res) => {
  const { email } = forgotPasswordSchema.parse(req.body)

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  })

  // Always return success to prevent email enumeration
  if (!user) {
    return res.json({ message: 'If the email exists, a reset link has been sent' })
  }

  const resetToken = crypto.randomUUID()
  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetToken,
      resetTokenExpires: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
    },
  })

  await sendPasswordResetEmail(user.email, resetToken)

  await logActivity({
    organizationId: user.memberships[0]?.organizationId || '',
    userId: user.id,
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: 'User',
    entityId: user.id,
  })

  res.json({ message: 'If the email exists, a reset link has been sent' })
}))

// Reset password
router.post('/reset-password', asyncHandler(async (req, res) => {
  const { token, password } = resetPasswordSchema.parse(req.body)

  const user = await prisma.user.findFirst({
    where: {
      resetToken: token,
      resetTokenExpires: { gt: new Date() },
    },
  })

  if (!user) {
    throw new AppError(400, 'Invalid or expired reset token', 'INVALID_RESET_TOKEN')
  }

  const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS || '12'))

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      resetToken: null,
      resetTokenExpires: null,
    },
  })

  await logActivity({
    organizationId: user.memberships[0]?.organizationId || '',
    userId: user.id,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'User',
    entityId: user.id,
  })

  res.json({ message: 'Password has been reset successfully' })
}))

// Verify email
router.post('/verify-email', asyncHandler(async (req, res) => {
  const { token } = verifyEmailSchema.parse(req.body)

  const user = await prisma.user.findFirst({
    where: {
      emailVerifyToken: token,
      emailVerifyExpires: { gt: new Date() },
    },
  })

  if (!user) {
    throw new AppError(400, 'Invalid or expired verification token', 'INVALID_VERIFY_TOKEN')
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      emailVerifyToken: null,
      emailVerifyExpires: null,
    },
  })

  await logActivity({
    organizationId: user.memberships[0]?.organizationId || '',
    userId: user.id,
    action: 'EMAIL_VERIFIED',
    entityType: 'User',
    entityId: user.id,
  })

  res.json({ message: 'Email verified successfully' })
}))

// Resend verification email
router.post('/resend-verification', asyncHandler(async (req, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body)

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  })

  if (!user || user.emailVerified) {
    return res.json({ message: 'If the email exists and is unverified, a verification link has been sent' })
  }

  const verifyToken = crypto.randomUUID()
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifyToken: verifyToken,
      emailVerifyExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  })

  await sendVerificationEmail(user.email, verifyToken)

  res.json({ message: 'If the email exists and is unverified, a verification link has been sent' })
}))

// Get current user
router.get('/me', asyncHandler(async (req, res) => {
  // This requires auth middleware, but we'll handle it in the protected routes
  res.json({ message: 'Use protected /api/organization/me endpoint' })
}))

async function createDefaultReminderRules(tx: any, organizationId: string) {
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
        organizationId,
        ...rule,
        template: getDefaultTemplate(rule.tone),
      },
    })
  }
}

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