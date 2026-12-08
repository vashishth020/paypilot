import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'
import { scheduleRemindersForInvoice, cancelRemindersForInvoice } from '../services/reminderScheduler.js'

const router = Router()

const createRuleSchema = z.object({
  name: z.string().min(1).max(100),
  triggerType: z.enum(['BEFORE_DUE', 'ON_DUE', 'AFTER_DUE']),
  triggerValue: z.number().int().min(0).max(90),
  tone: z.enum(['FRIENDLY', 'PROFESSIONAL', 'FIRM', 'FINAL_NOTICE']),
  template: z.string().min(1),
  isActive: z.boolean().default(true),
  sendTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).default('09:00'),
  businessDaysOnly: z.boolean().default(true),
  maxRetries: z.number().int().min(1).max(10).default(3),
})

const updateRuleSchema = createRuleSchema.partial()

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED', 'CANCELLED']).optional(),
  invoiceId: z.string().cuid().optional(),
  ruleId: z.string().cuid().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
})

// List reminder rules
router.get('/rules', asyncHandler(async (req: AuthRequest, res) => {
  const rules = await prisma.reminderRule.findMany({
    where: { organizationId: req.organization!.id },
    orderBy: { createdAt: 'asc' },
    include: {
      _count: { select: { jobs: true } },
    },
  })

  res.json({ rules })
}))

// Get reminder rule
router.get('/rules/:id', asyncHandler(async (req: AuthRequest, res) => {
  const rule = await prisma.reminderRule.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!rule) {
    throw new AppError(404, 'Reminder rule not found', 'NOT_FOUND')
  }

  res.json({ rule })
}))

// Create reminder rule
router.post('/rules', asyncHandler(async (req: AuthRequest, res) => {
  const data = createRuleSchema.parse(req.body)

  const rule = await prisma.reminderRule.create({
    data: {
      ...data,
      organizationId: req.organization!.id,
    },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_RULE_CREATED',
    entityType: 'ReminderRule',
    entityId: rule.id,
    metadata: data,
  })

  res.status(201).json({ rule })
}))

// Update reminder rule
router.patch('/rules/:id', asyncHandler(async (req: AuthRequest, res) => {
  const data = updateRuleSchema.parse(req.body)

  const rule = await prisma.reminderRule.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!rule) {
    throw new AppError(404, 'Reminder rule not found', 'NOT_FOUND')
  }

  const updated = await prisma.reminderRule.update({
    where: { id: rule.id },
    data,
  })

  // Reschedule pending jobs for this rule if trigger changed
  if (data.triggerType || data.triggerValue || data.sendTime || data.businessDaysOnly) {
    await prisma.reminderJob.updateMany({
      where: { ruleId: rule.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    })
    // TODO: Reschedule for affected invoices
  }

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_RULE_UPDATED',
    entityType: 'ReminderRule',
    entityId: rule.id,
    metadata: data,
  })

  res.json({ rule: updated })
}))

// Delete reminder rule
router.delete('/rules/:id', asyncHandler(async (req: AuthRequest, res) => {
  const rule = await prisma.reminderRule.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!rule) {
    throw new AppError(404, 'Reminder rule not found', 'NOT_FOUND')
  }

  // Cancel pending jobs
  await prisma.reminderJob.updateMany({
    where: { ruleId: rule.id, status: 'PENDING' },
    data: { status: 'CANCELLED' },
  })

  await prisma.reminderRule.delete({ where: { id: rule.id } })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_RULE_DELETED',
    entityType: 'ReminderRule',
    entityId: rule.id,
  })

  res.json({ message: 'Reminder rule deleted' })
}))

// Toggle rule active status
router.patch('/rules/:id/toggle', asyncHandler(async (req: AuthRequest, res) => {
  const rule = await prisma.reminderRule.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!rule) {
    throw new AppError(404, 'Reminder rule not found', 'NOT_FOUND')
  }

  const updated = await prisma.reminderRule.update({
    where: { id: rule.id },
    data: { isActive: !rule.isActive },
  })

  if (!updated.isActive) {
    await prisma.reminderJob.updateMany({
      where: { ruleId: rule.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    })
  }

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_RULE_TOGGLED',
    entityType: 'ReminderRule',
    entityId: rule.id,
    metadata: { isActive: updated.isActive },
  })

  res.json({ rule: updated })
}))

// List reminder jobs
router.get('/jobs', asyncHandler(async (req: AuthRequest, res) => {
  const { page, limit, status, invoiceId, ruleId, startDate, endDate } = querySchema.parse(req.query)
  const skip = (page - 1) * limit

  const where: any = { organizationId: req.organization!.id }

  if (status) where.status = status
  if (invoiceId) where.invoiceId = invoiceId
  if (ruleId) where.ruleId = ruleId
  if (startDate || endDate) {
    where.scheduledFor = {}
    if (startDate) where.scheduledFor.gte = new Date(startDate)
    if (endDate) where.scheduledFor.lte = new Date(endDate)
  }

  const [jobs, total] = await Promise.all([
    prisma.reminderJob.findMany({
      where,
      orderBy: { scheduledFor: 'asc' },
      skip,
      take: limit,
      include: {
        invoice: { select: { id: true, invoiceNumber: true, client: { select: { name: true } } } },
        rule: { select: { id: true, name: true, tone: true } },
      },
    }),
    prisma.reminderJob.count({ where }),
  ])

  res.json({
    jobs,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}))

// Get reminder job
router.get('/jobs/:id', asyncHandler(async (req: AuthRequest, res) => {
  const job = await prisma.reminderJob.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: {
      invoice: { include: { client: true } },
      rule: true,
    },
  })

  if (!job) {
    throw new AppError(404, 'Reminder job not found', 'NOT_FOUND')
  }

  res.json({ job })
}))

// Cancel reminder job
router.patch('/jobs/:id/cancel', asyncHandler(async (req: AuthRequest, res) => {
  const job = await prisma.reminderJob.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!job) {
    throw new AppError(404, 'Reminder job not found', 'NOT_FOUND')
  }

  if (job.status !== 'PENDING') {
    throw new AppError(400, 'Only pending jobs can be cancelled', 'INVALID_STATUS')
  }

  await prisma.reminderJob.update({
    where: { id: job.id },
    data: { status: 'CANCELLED' },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_JOB_CANCELLED',
    entityType: 'ReminderJob',
    entityId: job.id,
  })

  res.json({ message: 'Reminder job cancelled' })
}))

// Reschedule reminder job
router.patch('/jobs/:id/reschedule', asyncHandler(async (req: AuthRequest, res) => {
  const { scheduledFor } = z.object({ scheduledFor: z.string().datetime() }).parse(req.body)

  const job = await prisma.reminderJob.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!job) {
    throw new AppError(404, 'Reminder job not found', 'NOT_FOUND')
  }

  if (job.status !== 'PENDING') {
    throw new AppError(400, 'Only pending jobs can be rescheduled', 'INVALID_STATUS')
  }

  const updated = await prisma.reminderJob.update({
    where: { id: job.id },
    data: { scheduledFor: new Date(scheduledFor) },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_JOB_RESCHEDULED',
    entityType: 'ReminderJob',
    entityId: job.id,
    metadata: { newScheduledFor: scheduledFor },
  })

  res.json({ job: updated })
}))

// Manually trigger reminder for invoice
router.post('/trigger/:invoiceId', asyncHandler(async (req: AuthRequest, res) => {
  const { ruleId } = z.object({ ruleId: z.string().cuid() }).parse(req.body)

  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.invoiceId, organizationId: req.organization!.id },
    include: { client: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
    throw new AppError(400, 'Cannot send reminder for this invoice', 'INVALID_STATUS')
  }

  const rule = await prisma.reminderRule.findFirst({
    where: { id: ruleId, organizationId: req.organization!.id },
  })

  if (!rule) {
    throw new AppError(404, 'Reminder rule not found', 'NOT_FOUND')
  }

  // Create immediate job
  const job = await prisma.reminderJob.create({
    data: {
      organizationId: req.organization!.id,
      invoiceId: invoice.id,
      ruleId: rule.id,
      scheduledFor: new Date(),
      status: 'PENDING',
      idempotencyKey: `manual-${invoice.id}-${rule.id}-${Date.now()}`,
    },
  })

  // Process immediately (in background)
  // TODO: Add to processing queue

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'REMINDER_MANUALLY_TRIGGERED',
    entityType: 'ReminderJob',
    entityId: job.id,
    metadata: { invoiceId: invoice.id, ruleId: rule.id },
  })

  res.status(201).json({ job })
}))

export default router