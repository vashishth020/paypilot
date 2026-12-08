import { Response, NextFunction } from 'express'
import { AuthRequest } from './auth.js'
import { prisma } from '../index.js'

export async function organizationMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.user?.organizationId) {
      return res.status(400).json({ error: 'No organization context' })
    }

    const organization = await prisma.organization.findUnique({
      where: { id: req.user.organizationId },
    })

    if (!organization) {
      return res.status(404).json({ error: 'Organization not found' })
    }

    // Attach organization to request
    req.organization = organization
    next()
  } catch (error) {
    console.error('Organization middleware error:', error)
    res.status(500).json({ error: 'Organization context error' })
  }
}

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      organization?: {
        id: string
        name: string
        slug: string
        currency: string
        timezone: string
        reminderTone: string
        subscriptionTier: string
        subscriptionStatus: string
        stripeCustomerId: string | null
      }
    }
  }
}