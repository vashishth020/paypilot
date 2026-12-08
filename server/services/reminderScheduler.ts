// Reminder Scheduler Service
// Handles scheduling and processing of reminder jobs

import { PrismaClient, ReminderJobStatus, TriggerType } from '@prisma/client'
import { format, addDays, addBusinessDays, isWeekend, setHours, setMinutes } from 'date-fns'
import { prisma } from '../index.js'
import { sendInvoiceReminder, renderReminderTemplate } from './email.js'
import { logActivity } from './activity.js'

const BATCH_SIZE = 50
const PROCESSING_INTERVAL = 60000 // 1 minute

let isProcessing = false

export function startReminderScheduler(): void {
  console.log('⏰ Starting reminder scheduler')

  // Process pending reminders every minute
  setInterval(processPendingReminders, PROCESSING_INTERVAL)

  // Schedule new reminders for sent invoices every hour
  setInterval(scheduleNewReminders, 3600000)

  // Initial run
  setTimeout(() => {
    processPendingReminders()
    scheduleNewReminders()
  }, 5000)
}

async function processPendingReminders(): Promise<void> {
  if (isProcessing) return
  isProcessing = true

  try {
    const now = new Date()

    // Find pending jobs that are due
    const jobs = await prisma.reminderJob.findMany({
      where: {
        status: 'PENDING',
        scheduledFor: { lte: now },
      },
      take: BATCH_SIZE,
      include: {
        invoice: { include: { client: true } },
        rule: true,
        organization: true,
      },
    })

    for (const job of jobs) {
      await processReminderJob(job)
    }
  } catch (error) {
    console.error('Error processing reminders:', error)
  } finally {
    isProcessing = false
  }
}

async function processReminderJob(job: any): Promise<void> {
  const { invoice, rule, organization } = job

  // Skip if invoice is paid or cancelled
  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
    await prisma.reminderJob.update({
      where: { id: job.id },
      data: { status: 'SKIPPED', error: 'Invoice paid or cancelled' },
    })
    return
  }

  // Check idempotency
  const existingLog = await prisma.emailLog.findFirst({
    where: {
      organizationId: organization.id,
      invoiceId: invoice.id,
      tags: { path: ['type'], equals: 'reminder' }, // This won't work with JSON - need different approach
    },
  })

  // Use idempotency key
  const existingByKey = await prisma.emailLog.findFirst({
    where: {
      organizationId: organization.id,
      invoiceId: invoice.id,
      providerId: job.idempotencyKey,
    },
  })

  if (existingByKey) {
    await prisma.reminderJob.update({
      where: { id: job.id },
      data: { status: 'SKIPPED', error: 'Already sent (idempotency)' },
    })
    return
  }

  // Check business hours if configured
  if (rule.businessDaysOnly && isWeekend(new Date())) {
    // Reschedule to next business day
    const nextBusinessDay = addBusinessDays(new Date(), 1)
    nextBusinessDay.setHours(9, 0, 0, 0)

    await prisma.reminderJob.update({
      where: { id: job.id },
      data: {
        scheduledFor: nextBusinessDay,
        attempts: job.attempts + 1,
      },
    })
    return
  }

  // Check send time
  const [hours, minutes] = rule.sendTime.split(':').map(Number)
  const scheduledTime = setMinutes(setHours(new Date(), hours), minutes)

  if (new Date() < scheduledTime) {
    // Not time yet, reschedule for today at send time
    await prisma.reminderJob.update({
      where: { id: job.id },
      data: { scheduledFor: scheduledTime },
    })
    return
  }

  // Mark as processing
  await prisma.reminderJob.update({
    where: { id: job.id },
    data: { status: 'PROCESSING', lastAttemptAt: new Date(), attempts: job.attempts + 1 },
  })

  try {
    // Calculate days overdue
    const dueDate = new Date(invoice.dueDate)
    const daysOverdue = Math.max(0, Math.floor((Date.now() - dueDate.getTime()) / (1000 * 60 * 60 * 24)))

    // Render template
    const paymentInstructions = getPaymentInstructions(organization)
    const { html, text } = renderReminderTemplate(rule.template, {
      clientName: invoice.client.name,
      invoiceNumber: invoice.invoiceNumber,
      amount: new Intl.NumberFormat('en-US', { style: 'currency', currency: invoice.currency }).format(Number(invoice.amount)),
      dueDate: format(dueDate, 'MMMM d, yyyy'),
      daysOverdue,
      businessName: organization.name,
      paymentInstructions,
    })

    // Send email
    const result = await sendInvoiceReminder(
      invoice.client.email,
      `Reminder: Invoice ${invoice.invoiceNumber} - ${new Intl.NumberFormat('en-US', { style: 'currency', currency: invoice.currency }).format(Number(invoice.amount))}`,
      html,
      text,
      invoice.id,
      organization.id
    )

    if (result) {
      await prisma.reminderJob.update({
        where: { id: job.id },
        data: { status: 'SENT', sentAt: new Date() },
      })

      // Update email log with idempotency key
      await prisma.emailLog.update({
        where: { id: result.id },
        data: { providerId: job.idempotencyKey },
      })

      await logActivity({
        organizationId: organization.id,
        userId: null,
        action: 'REMINDER_SENT',
        entityType: 'ReminderJob',
        entityId: job.id,
        metadata: { invoiceId: invoice.id, ruleId: rule.id, tone: rule.tone },
      })
    } else {
      throw new Error('Email send failed')
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    // Check if max retries reached
    if (job.attempts + 1 >= rule.maxRetries) {
      await prisma.reminderJob.update({
        where: { id: job.id },
        data: { status: 'FAILED', error: errorMessage },
      })
    } else {
      // Reschedule with exponential backoff
      const delayMinutes = Math.pow(2, job.attempts) * 15 // 15, 30, 60 minutes
      const retryAt = addMinutes(new Date(), delayMinutes)

      await prisma.reminderJob.update({
        where: { id: job.id },
        data: { status: 'PENDING', scheduledFor: retryAt, error: errorMessage },
      })
    }

    await logActivity({
      organizationId: organization.id,
      userId: null,
      action: 'REMINDER_FAILED',
      entityType: 'ReminderJob',
      entityId: job.id,
      metadata: { invoiceId: invoice.id, error: errorMessage, attempt: job.attempts + 1 },
    })
  }
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000)
}

function getPaymentInstructions(organization: any): string {
  // In a real app, this would come from organization settings
  return `Payment can be made via bank transfer to:\n${organization.name}\nAccount: **** **** **** 1234\nRouting: 123456789\n\nOr pay online at: ${process.env.CLIENT_URL}/pay/[invoiceId]`
}

async function scheduleNewReminders(): Promise<void> {
  try {
    // Find sent invoices that don't have reminder jobs scheduled
    const invoices = await prisma.invoice.findMany({
      where: {
        status: { in: ['SENT', 'PENDING', 'OVERDUE', 'PARTIALLY_PAID'] },
        organization: { subscriptionStatus: { in: ['ACTIVE', 'TRIAL'] } },
      },
      include: { organization: true },
    })

    for (const invoice of invoices) {
      await scheduleRemindersForInvoice(invoice.id)
    }
  } catch (error) {
    console.error('Error scheduling new reminders:', error)
  }
}

export async function scheduleRemindersForInvoice(invoiceId: string): Promise<void> {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { organization: { include: { reminderRules: { where: { isActive: true } } } } },
  })

  if (!invoice) return

  const rules = invoice.organization.reminderRules
  const dueDate = new Date(invoice.dueDate)
  const now = new Date()

  for (const rule of rules) {
    let scheduledFor: Date

    switch (rule.triggerType) {
      case 'BEFORE_DUE':
        scheduledFor = addDays(dueDate, -rule.triggerValue)
        break
      case 'ON_DUE':
        scheduledFor = dueDate
        break
      case 'AFTER_DUE':
        scheduledFor = addDays(dueDate, rule.triggerValue)
        break
      default:
        continue
    }

    // Apply send time
    const [hours, minutes] = rule.sendTime.split(':').map(Number)
    scheduledFor = setMinutes(setHours(scheduledFor, hours), minutes)

    // Apply business days only
    if (rule.businessDaysOnly && isWeekend(scheduledFor)) {
      scheduledFor = addBusinessDays(scheduledFor, 1)
      scheduledFor = setMinutes(setHours(scheduledFor, hours), minutes)
    }

    // Skip if in the past
    if (scheduledFor <= now) continue

    // Check if job already exists (idempotency)
    const idempotencyKey = `auto-${invoiceId}-${rule.id}-${format(scheduledFor, 'yyyy-MM-dd')}`

    const existing = await prisma.reminderJob.findFirst({
      where: { idempotencyKey },
    })

    if (existing) continue

    // Create reminder job
    await prisma.reminderJob.create({
      data: {
        organizationId: invoice.organizationId,
        invoiceId: invoice.id,
        ruleId: rule.id,
        scheduledFor,
        status: 'PENDING',
        idempotencyKey,
      },
    })
  }
}

export async function cancelRemindersForInvoice(invoiceId: string): Promise<void> {
  await prisma.reminderJob.updateMany({
    where: { invoiceId, status: 'PENDING' },
    data: { status: 'CANCELLED' },
  })
}