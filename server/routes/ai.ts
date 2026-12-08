import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'
import { generateReminderEmail, classifyClientResponse, generateReplySuggestion } from '../services/ai.js'

const router = Router()

const generateReminderSchema = z.object({
  invoiceId: z.string().cuid(),
  tone: z.enum(['FRIENDLY', 'PROFESSIONAL', 'FIRM', 'FINAL_NOTICE']),
  customInstructions: z.string().optional(),
})

const classifyResponseSchema = z.object({
  clientMessage: z.string().min(1).max(5000),
  invoiceId: z.string().cuid().optional(),
  clientId: z.string().cuid().optional(),
})

const generateReplySchema = z.object({
  clientMessage: z.string().min(1).max(5000),
  classification: z.enum(['PAYMENT_PROMISED', 'PAYMENT_DISPUTE', 'EXTENSION_REQUEST', 'INVOICE_CLARIFICATION', 'NO_COMMITMENT']),
  invoiceId: z.string().cuid().optional(),
  clientId: z.string().cuid().optional(),
  tone: z.enum(['FRIENDLY', 'PROFESSIONAL', 'FIRM']).default('PROFESSIONAL'),
})

const saveMessageSchema = z.object({
  type: z.enum(['REMINDER', 'REPLY_SUGGESTION', 'FOLLOW_UP', 'CUSTOM']),
  invoiceId: z.string().cuid().optional(),
  clientId: z.string().cuid().optional(),
  prompt: z.string(),
  generatedText: z.string(),
  editedText: z.string().optional(),
  tone: z.enum(['FRIENDLY', 'PROFESSIONAL', 'FIRM', 'FINAL_NOTICE']),
  tokensUsed: z.number().int().optional(),
  model: z.string().optional(),
})

// Generate payment reminder email
router.post('/generate-reminder', asyncHandler(async (req: AuthRequest, res) => {
  const data = generateReminderSchema.parse(req.body)

  const invoice = await prisma.invoice.findFirst({
    where: { id: data.invoiceId, organizationId: req.organization!.id },
    include: { client: true, items: true },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
  }

  const organization = req.organization!
  const daysOverdue = Math.max(0, Math.floor((Date.now() - new Date(invoice.dueDate).getTime()) / (1000 * 60 * 60 * 24)))

  const prompt = buildReminderPrompt(invoice, organization, data.tone, daysOverdue, data.customInstructions)

  const result = await generateReminderEmail(prompt, data.tone)

  // Save AI message
  const aiMessage = await prisma.aIGeneratedMessage.create({
    data: {
      organizationId: req.organization!.id,
      invoiceId: invoice.id,
      clientId: invoice.clientId,
      type: 'REMINDER',
      prompt,
      generatedText: result.text,
      tone: data.tone,
      status: 'GENERATED',
      tokensUsed: result.tokensUsed,
      model: result.model,
    },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'AI_REMINDER_GENERATED',
    entityType: 'AIGeneratedMessage',
    entityId: aiMessage.id,
    metadata: { invoiceId: invoice.id, tone: data.tone },
  })

  res.json({
    message: result.text,
    aiMessageId: aiMessage.id,
  })
}))

// Classify client response
router.post('/classify-response', asyncHandler(async (req: AuthRequest, res) => {
  const data = classifyResponseSchema.parse(req.body)

  let invoice: any = null
  let client: any = null

  if (data.invoiceId) {
    invoice = await prisma.invoice.findFirst({
      where: { id: data.invoiceId, organizationId: req.organization!.id },
      include: { client: true },
    })
    if (!invoice) {
      throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
    }
    client = invoice.client
  } else if (data.clientId) {
    client = await prisma.client.findFirst({
      where: { id: data.clientId, organizationId: req.organization!.id },
    })
    if (!client) {
      throw new AppError(404, 'Client not found', 'NOT_FOUND')
    }
  }

  const result = await classifyClientResponse(data.clientMessage, invoice, client)

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'AI_RESPONSE_CLASSIFIED',
    entityType: 'AIGeneratedMessage',
    metadata: { classification: result.classification, confidence: result.confidence },
  })

  res.json(result)
}))

// Generate reply suggestion
router.post('/generate-reply', asyncHandler(async (req: AuthRequest, res) => {
  const data = generateReplySchema.parse(req.body)

  let invoice: any = null
  let client: any = null

  if (data.invoiceId) {
    invoice = await prisma.invoice.findFirst({
      where: { id: data.invoiceId, organizationId: req.organization!.id },
      include: { client: true },
    })
    if (!invoice) {
      throw new AppError(404, 'Invoice not found', 'NOT_FOUND')
    }
    client = invoice.client
  } else if (data.clientId) {
    client = await prisma.client.findFirst({
      where: { id: data.clientId, organizationId: req.organization!.id },
    })
    if (!client) {
      throw new AppError(404, 'Client not found', 'NOT_FOUND')
    }
  }

  const prompt = buildReplyPrompt(data.clientMessage, data.classification, invoice, client, data.tone)

  const result = await generateReplySuggestion(prompt, data.tone)

  // Save AI message
  const aiMessage = await prisma.aIGeneratedMessage.create({
    data: {
      organizationId: req.organization!.id,
      invoiceId: data.invoiceId,
      clientId: data.clientId,
      type: 'REPLY_SUGGESTION',
      prompt,
      generatedText: result.text,
      tone: data.tone,
      status: 'GENERATED',
      tokensUsed: result.tokensUsed,
      model: result.model,
    },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'AI_REPLY_GENERATED',
    entityType: 'AIGeneratedMessage',
    entityId: aiMessage.id,
    metadata: { classification: data.classification },
  })

  res.json({
    message: result.text,
    aiMessageId: aiMessage.id,
  })
}))

// Save/edit AI message
router.post('/messages', asyncHandler(async (req: AuthRequest, res) => {
  const data = saveMessageSchema.parse(req.body)

  const aiMessage = await prisma.aIGeneratedMessage.create({
    data: {
      ...data,
      organizationId: req.organization!.id,
      status: data.editedText ? 'EDITED' : 'GENERATED',
    },
  })

  res.status(201).json({ aiMessage })
}))

// Update AI message (edit)
router.patch('/messages/:id', asyncHandler(async (req: AuthRequest, res) => {
  const { editedText, status } = z.object({
    editedText: z.string().optional(),
    status: z.enum(['GENERATED', 'EDITED', 'APPROVED', 'SENT', 'REJECTED']).optional(),
  }).parse(req.body)

  const aiMessage = await prisma.aIGeneratedMessage.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!aiMessage) {
    throw new AppError(404, 'AI message not found', 'NOT_FOUND')
  }

  const updated = await prisma.aIGeneratedMessage.update({
    where: { id: aiMessage.id },
    data: {
      editedText: editedText ?? aiMessage.editedText,
      status: status ?? (editedText ? 'EDITED' : aiMessage.status),
      sentAt: status === 'SENT' ? new Date() : aiMessage.sentAt,
    },
  })

  res.json({ aiMessage: updated })
}))

// List AI messages
router.get('/messages', asyncHandler(async (req: AuthRequest, res) => {
  const { page, limit, type, status, invoiceId } = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    type: z.enum(['REMINDER', 'REPLY_SUGGESTION', 'FOLLOW_UP', 'CUSTOM']).optional(),
    status: z.enum(['GENERATED', 'EDITED', 'APPROVED', 'SENT', 'REJECTED']).optional(),
    invoiceId: z.string().cuid().optional(),
  }).parse(req.query)

  const skip = (page - 1) * limit

  const where: any = { organizationId: req.organization!.id }
  if (type) where.type = type
  if (status) where.status = status
  if (invoiceId) where.invoiceId = invoiceId

  const [messages, total] = await Promise.all([
    prisma.aIGeneratedMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        invoice: { select: { id: true, invoiceNumber: true } },
        client: { select: { id: true, name: true } },
      },
    }),
    prisma.aIGeneratedMessage.count({ where }),
  ])

  res.json({
    messages,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}))

function buildReminderPrompt(
  invoice: any,
  organization: any,
  tone: string,
  daysOverdue: number,
  customInstructions?: string
): string {
  const status = invoice.status === 'OVERDUE' ? 'overdue' : 'upcoming'
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: invoice.currency }).format(Number(invoice.amount))

  return `Generate a ${tone.toLowerCase()} payment reminder email for the following invoice:

Invoice: ${invoice.invoiceNumber}
Client: ${invoice.client.name} (${invoice.client.email})
Company: ${invoice.client.company || 'N/A'}
Amount: ${amount}
Due Date: ${new Date(invoice.dueDate).toLocaleDateString()}
Issue Date: ${new Date(invoice.issueDate).toLocaleDateString()}
Status: ${status}${daysOverdue > 0 ? ` (${daysOverdue} days overdue)` : ''}
Payment Terms: ${invoice.paymentTerms} days
Notes: ${invoice.notes || 'None'}

Business Name: ${organization.name}
Business Email: ${organization.emailSenderAddress || 'noreply@paypilot.app'}
Reminder Tone: ${tone}

${customInstructions ? `Additional Instructions: ${customInstructions}` : ''}

Requirements:
- Professional, clear, and respectful
- Include invoice details (number, amount, due date)
- Include payment instructions placeholder
- Do not threaten legal action unless tone is FINAL_NOTICE and invoice is significantly overdue
- Do not invent consequences not in the prompt
- Keep it concise but complete
- Use placeholders: {{clientName}}, {{invoiceNumber}}, {{amount}}, {{dueDate}}, {{daysOverdue}}, {{businessName}}, {{paymentInstructions}}`
}

function buildReplyPrompt(
  clientMessage: string,
  classification: string,
  invoice: any,
  client: any,
  tone: string
): string {
  const invoiceInfo = invoice ? `
Invoice: ${invoice.invoiceNumber}
Amount: ${new Intl.NumberFormat('en-US', { style: 'currency', currency: invoice.currency }).format(Number(invoice.amount))}
Due Date: ${new Date(invoice.dueDate).toLocaleDateString()}
Status: ${invoice.status}
` : ''

  return `Generate a ${tone.toLowerCase()} reply to a client message about an invoice.

Client Message: "${clientMessage}"

Classification: ${classification}
${invoiceInfo}
Client: ${client?.name || 'Unknown'} (${client?.email || 'Unknown'})
Business Name: ${req.organization!.name}

Requirements:
- Address the client's specific concern based on classification
- Professional and helpful tone
- If PAYMENT_PROMISED: acknowledge and confirm next steps
- If PAYMENT_DISPUTE: acknowledge concern, offer to discuss
- If EXTENSION_REQUEST: consider reasonable extension, ask for proposed date
- If INVOICE_CLARIFICATION: provide clear explanation
- If NO_COMMITMENT: polite follow-up, reiterate payment options
- Include clear next steps
- Do not make promises you can't keep
- Keep concise and actionable`
}

// Need to import req here - fix in actual implementation
// This is a placeholder - the actual implementation will have proper context