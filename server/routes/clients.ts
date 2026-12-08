import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { logActivity } from '../services/activity.js'
import { AuthRequest } from '../middleware/auth.js'

const router = Router()

const createClientSchema = z.object({
  name: z.string().min(1).max(100),
  company: z.string().max(100).optional(),
  email: z.string().email(),
  phone: z.string().max(30).optional(),
  billingAddress: z.object({
    line1: z.string().optional(),
    line2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    postalCode: z.string().optional(),
    country: z.string().length(2).optional(),
  }).optional(),
  currency: z.string().length(3).default('USD'),
  notes: z.string().optional(),
})

const updateClientSchema = createClientSchema.partial()

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  archived: z.coerce.boolean().default(false),
  sortBy: z.enum(['name', 'company', 'email', 'createdAt', 'outstandingBalance']).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
})

// List clients
router.get('/', asyncHandler(async (req: AuthRequest, res) => {
  const { page, limit, search, archived, sortBy, sortOrder } = querySchema.parse(req.query)
  const skip = (page - 1) * limit

  const where: any = {
    organizationId: req.organization!.id,
    archived,
  }

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { company: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ]
  }

  const [clients, total] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit,
      include: {
        _count: { select: { invoices: true } },
        invoices: {
          where: { status: { in: ['SENT', 'PENDING', 'OVERDUE', 'PARTIALLY_PAID'] } },
          select: { amount: true, currency: true },
        },
      },
    }),
    prisma.client.count({ where }),
  ])

  // Calculate outstanding balance for each client
  const clientsWithBalance = clients.map(client => {
    const outstanding = client.invoices.reduce((sum, inv) => {
      const paid = inv.amount // This would need actual payment calculation
      return sum + Number(inv.amount) // Simplified - would need proper calculation
    }, 0)
    return {
      ...client,
      outstandingBalance: outstanding,
      totalInvoiced: client.invoices.reduce((sum, inv) => sum + Number(inv.amount), 0),
      invoiceCount: client._count.invoices,
    }
  })

  res.json({
    clients: clientsWithBalance,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  })
}))

// Get single client with details
router.get('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const client = await prisma.client.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: {
      invoices: {
        orderBy: { issueDate: 'desc' },
        include: {
          items: true,
          payments: true,
        },
      },
      payments: {
        orderBy: { receivedAt: 'desc' },
      },
    },
  })

  if (!client) {
    throw new AppError(404, 'Client not found', 'NOT_FOUND')
  }

  // Calculate totals
  const totalInvoiced = client.invoices.reduce((sum, inv) => sum + Number(inv.amount), 0)
  const totalPaid = client.payments.reduce((sum, p) => sum + Number(p.amount), 0)
  const outstandingBalance = totalInvoiced - totalPaid

  res.json({
    client: {
      ...client,
      totalInvoiced,
      totalPaid,
      outstandingBalance,
    },
  })
}))

// Create client
router.post('/', asyncHandler(async (req: AuthRequest, res) => {
  const data = createClientSchema.parse(req.body)

  // Check for duplicate email
  const existing = await prisma.client.findFirst({
    where: { organizationId: req.organization!.id, email: data.email },
  })
  if (existing) {
    throw new AppError(409, 'Client with this email already exists', 'DUPLICATE_EMAIL')
  }

  const client = await prisma.client.create({
    data: {
      ...data,
      organizationId: req.organization!.id,
    },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'CLIENT_CREATED',
    entityType: 'Client',
    entityId: client.id,
    metadata: data,
  })

  res.status(201).json({ client })
}))

// Update client
router.patch('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const data = updateClientSchema.parse(req.body)

  const client = await prisma.client.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!client) {
    throw new AppError(404, 'Client not found', 'NOT_FOUND')
  }

  // Check for duplicate email if changing
  if (data.email && data.email !== client.email) {
    const existing = await prisma.client.findFirst({
      where: { organizationId: req.organization!.id, email: data.email },
    })
    if (existing) {
      throw new AppError(409, 'Client with this email already exists', 'DUPLICATE_EMAIL')
    }
  }

  const updated = await prisma.client.update({
    where: { id: client.id },
    data,
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'CLIENT_UPDATED',
    entityType: 'Client',
    entityId: client.id,
    metadata: data,
  })

  res.json({ client: updated })
}))

// Archive client
router.patch('/:id/archive', asyncHandler(async (req: AuthRequest, res) => {
  const client = await prisma.client.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!client) {
    throw new AppError(404, 'Client not found', 'NOT_FOUND')
  }

  await prisma.client.update({
    where: { id: client.id },
    data: { archived: true },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'CLIENT_ARCHIVED',
    entityType: 'Client',
    entityId: client.id,
  })

  res.json({ message: 'Client archived' })
}))

// Restore client
router.patch('/:id/restore', asyncHandler(async (req: AuthRequest, res) => {
  const client = await prisma.client.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
  })

  if (!client) {
    throw new AppError(404, 'Client not found', 'NOT_FOUND')
  }

  await prisma.client.update({
    where: { id: client.id },
    data: { archived: false },
  })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'CLIENT_RESTORED',
    entityType: 'Client',
    entityId: client.id,
  })

  res.json({ message: 'Client restored' })
}))

// Delete client (only if no invoices)
router.delete('/:id', asyncHandler(async (req: AuthRequest, res) => {
  const client = await prisma.client.findFirst({
    where: { id: req.params.id, organizationId: req.organization!.id },
    include: { _count: { select: { invoices: true } } },
  })

  if (!client) {
    throw new AppError(404, 'Client not found', 'NOT_FOUND')
  }

  if (client._count.invoices > 0) {
    throw new AppError(400, 'Cannot delete client with invoices. Archive instead.', 'HAS_INVOICES')
  }

  await prisma.client.delete({ where: { id: client.id } })

  await logActivity({
    organizationId: req.organization!.id,
    userId: req.user!.id,
    action: 'CLIENT_DELETED',
    entityType: 'Client',
    entityId: client.id,
  })

  res.json({ message: 'Client deleted' })
}))

export default router