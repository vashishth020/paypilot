// Activity Logging Service

import { prisma } from '../index.js'

interface LogActivityOptions {
  organizationId: string
  userId?: string | null
  action: string
  entityType: string
  entityId?: string
  metadata?: any
  ipAddress?: string
  userAgent?: string
}

export async function logActivity(options: LogActivityOptions): Promise<void> {
  try {
    await prisma.activityLog.create({
      data: {
        organizationId: options.organizationId,
        userId: options.userId,
        action: options.action,
        entityType: options.entityType,
        entityId: options.entityId,
        metadata: options.metadata,
        ipAddress: options.ipAddress,
        userAgent: options.userAgent,
      },
    })
  } catch (error) {
    // Don't throw - activity logging should never break the main flow
    console.error('Failed to log activity:', error)
  }
}

export async function getActivityLog(
  organizationId: string,
  options: {
    userId?: string
    entityType?: string
    entityId?: string
    action?: string
    startDate?: Date
    endDate?: Date
    page?: number
    limit?: number
  } = {}
): Promise<{ logs: any[]; total: number }> {
  const { userId, entityType, entityId, action, startDate, endDate, page = 1, limit = 50 } = options
  const skip = (page - 1) * limit

  const where: any = { organizationId }
  if (userId) where.userId = userId
  if (entityType) where.entityType = entityType
  if (entityId) where.entityId = entityId
  if (action) where.action = action
  if (startDate || endDate) {
    where.createdAt = {}
    if (startDate) where.createdAt.gte = startDate
    if (endDate) where.createdAt.lte = endDate
  }

  const [logs, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    }),
    prisma.activityLog.count({ where }),
  ])

  return { logs, total }
}