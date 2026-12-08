import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

const updateOrgSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  country: z.string().length(2).optional(),
  currency: z.string().length(3).optional(),
  timezone: z.string().optional(),
  businessType: z.enum(['FREELANCER', 'AGENCY', 'CONSULTANT', 'SMALL_BUSINESS', 'OTHER']).optional(),
  reminderTone: z.enum(['FRIENDLY', 'PROFESSIONAL', 'FIRM', 'FINAL_NOTICE']).optional(),
  emailSenderName: z.string().max(100).optional(),
  emailSenderAddress: z.string().email().optional(),
  defaultPaymentTerms: z.number().int().min(0).max(365).optional(),
})

const updateProfileSchema = z.object({
  firstName: z.string().min(1).max(50).optional(),
  lastName: z.string().min(1).max(50).optional(),
  avatarUrl: z.string().url().optional(),
})

// Get current organization with user info
router.get('/me', asyncHandler(async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: {
      memberships: {
        where: { organizationId: req.organization!.id },
        include: { organization: true },
      },
      notificationPreference: true,
    },
  })

  if (!user || user.memberships.length === 0) {
    throw new AppError(404, 'Organization not found', 'NOT_FOUND')
  }

  const membership = user.memberships[0]

  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      emailVerified: user.emailVerified,
      role: membership.role,
      notificationPreferences: user.notificationPreference,
    },
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      logoUrl: membership.organization.logoUrl,
      country: membership.organization.country,
      currency: membership.organization.currency,
      timezone: membership.organization.timezone,
      businessType: membership.organization.businessType,
      reminderTone: membership.organization.reminderTone,
      emailSenderName: membership.organization.emailSenderName,
      emailSenderAddress: membership.organization.emailSenderAddress,
      defaultPaymentTerms: membership.organization.defaultPaymentTerms,
      subscriptionTier: membership.organization.subscriptionTier,
      subscriptionStatus: membership.organization.subscriptionStatus,
      trialEndsAt: membership.organization.trialEndsAt,
    },
  })
}))

// Update organization
router.patch('/', asyncHandler(async (req: AuthRequest, res) => {
  // Check permissions
  const membership = await prisma.membership.findFirst({
    where: { userId: req.user!.id, organizationId: req.organization!.id },
  })

  if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
    throw new AppError(403, 'Insufficient permissions', 'FORBIDDEN')
  }

  const data = updateOrgSchema.parse(req.body)

  const organization = await prisma.organization.update({
    where: { id: req.organization!.id },
    data,
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'ORGANIZATION_UPDATED',
    entityType: 'Organization',
    entityId: organization.id,
    metadata: data,
  })

  res.json({ organization })
}))

// Update user profile
router.patch('/profile', asyncHandler(async (req: AuthRequest, res) => {
  const data = updateProfileSchema.parse(req.body)

  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data,
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'PROFILE_UPDATED',
    entityType: 'User',
    entityId: user.id,
    metadata: data,
  })

  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
    },
  })
}))

// Get memberships
router.get('/memberships', asyncHandler(async (req: AuthRequest, res) => {
  const memberships = await prisma.membership.findMany({
    where: { userId: req.user!.id, acceptedAt: { not: null } },
    include: { organization: true },
  })

  res.json({ memberships })
}))

// Invite team member
router.post('/invitations', asyncHandler(async (req: AuthRequest, res) => {
  const membership = await prisma.membership.findFirst({
    where: { userId: req.user!.id, organizationId: req.organization!.id },
  })

  if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
    throw new AppError(403, 'Insufficient permissions', 'FORBIDDEN')
  }

  const { email, role } = z.object({
    email: z.string().email(),
    role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
  }).parse(req.body)

  // Check if user exists
  let user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })

  if (user) {
    // Check if already a member
    const existing = await prisma.membership.findFirst({
      where: { userId: user.id, organizationId: req.organization!.id },
    })
    if (existing) {
      throw new AppError(409, 'User is already a member', 'ALREADY_MEMBER')
    }
  } else {
    // Create user with placeholder password (they'll set it on first login)
    user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash: await import('bcryptjs').then(b => b.hash(crypto.randomUUID(), 12)),
        firstName: '',
        lastName: '',
        emailVerified: false,
      },
    })
    await prisma.notificationPreference.create({ data: { userId: user.id } })
  }

  const invitation = await prisma.membership.create({
    data: {
      userId: user.id,
      organizationId: req.organization!.id,
      role,
      invitedBy: req.user!.id,
    },
  })

  // TODO: Send invitation email

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'MEMBER_INVITED',
    entityType: 'Membership',
    entityId: invitation.id,
    metadata: { email, role },
  })

  res.status(201).json({ invitation })
}))

// Accept invitation
router.post('/invitations/:id/accept', asyncHandler(async (req: AuthRequest, res) => {
  const invitation = await prisma.membership.findUnique({
    where: { id: req.params.id },
    include: { organization: true },
  })

  if (!invitation || invitation.acceptedAt) {
    throw new AppError(404, 'Invitation not found', 'NOT_FOUND')
  }

  if (invitation.userId !== req.user!.id) {
    throw new AppError(403, 'Not authorized', 'FORBIDDEN')
  }

  await prisma.membership.update({
    where: { id: invitation.id },
    data: { acceptedAt: new Date() },
  })

  await logActivity({
    organizationId: invitation.organizationId,
    userId: req.user!.id,
    action: 'INVITATION_ACCEPTED',
    entityType: 'Membership',
    entityId: invitation.id,
  })

  res.json({ message: 'Invitation accepted' })
}))

// Remove member
router.delete('/members/:userId', asyncHandler(async (req: AuthRequest, res) => {
  const membership = await prisma.membership.findFirst({
    where: { userId: req.user!.id, organizationId: req.organization!.id },
  })

  if (!membership || membership.role !== 'OWNER') {
    throw new AppError(403, 'Only owners can remove members', 'FORBIDDEN')
  }

  const targetMembership = await prisma.membership.findFirst({
    where: { userId: req.params.userId, organizationId: req.organization!.id },
  })

  if (!targetMembership) {
    throw new AppError(404, 'Member not found', 'NOT_FOUND')
  }

  if (targetMembership.role === 'OWNER') {
    throw new AppError(400, 'Cannot remove owner', 'CANNOT_REMOVE_OWNER')
  }

  await prisma.membership.delete({ where: { id: targetMembership.id } })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'MEMBER_REMOVED',
    entityType: 'Membership',
    entityId: targetMembership.id,
    metadata: { removedUserId: req.params.userId },
  })

  res.json({ message: 'Member removed' })
}))

// Update member role
router.patch('/members/:userId', asyncHandler(async (req: AuthRequest, res) => {
  const membership = await prisma.membership.findFirst({
    where: { userId: req.user!.id, organizationId: req.organization!.id },
  })

  if (!membership || membership.role !== 'OWNER') {
    throw new AppError(403, 'Only owners can change roles', 'FORBIDDEN')
  }

  const { role } = z.object({ role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']) }).parse(req.body)

  const targetMembership = await prisma.membership.findFirst({
    where: { userId: req.params.userId, organizationId: req.organization!.id },
  })

  if (!targetMembership) {
    throw new AppError(404, 'Member not found', 'NOT_FOUND')
  }

  if (targetMembership.role === 'OWNER') {
    throw new AppError(400, 'Cannot change owner role', 'CANNOT_CHANGE_OWNER')
  }

  await prisma.membership.update({
    where: { id: targetMembership.id },
    data: { role },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'MEMBER_ROLE_CHANGED',
    entityType: 'Membership',
    entityId: targetMembership.id,
    metadata: { newRole: role },
  })

  res.json({ message: 'Role updated' })
}))

export default router