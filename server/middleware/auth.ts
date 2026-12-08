import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { prisma } from '../index.js'

export interface AuthRequest extends Request {
  user?: {
    id: string
    email: string
    organizationId: string
    role: string
  }
}

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization

    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' })
    }

    const token = authHeader.substring(7)

    let decoded: any
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET!)
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired token' })
    }

    // Get user with membership
    const membership = await prisma.membership.findFirst({
      where: {
        userId: decoded.userId,
        acceptedAt: { not: null },
      },
      include: {
        organization: true,
      },
    })

    if (!membership) {
      return res.status(401).json({ error: 'No active organization membership' })
    }

    req.user = {
      id: decoded.userId,
      email: decoded.email,
      organizationId: membership.organizationId,
      role: membership.role,
    }

    next()
  } catch (error) {
    console.error('Auth middleware error:', error)
    res.status(500).json({ error: 'Authentication error' })
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' })
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }

    next()
  }
}

export function generateTokens(userId: string, email: string, organizationId: string, role: string) {
  const accessToken = jwt.sign(
    { userId, email, organizationId, role },
    process.env.JWT_SECRET!,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  )

  const refreshToken = jwt.sign(
    { userId, type: 'refresh' },
    process.env.REFRESH_TOKEN_SECRET!,
    { expiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '30d' }
  )

  return { accessToken, refreshToken }
}

export function verifyRefreshToken(token: string) {
  return jwt.verify(token, process.env.REFRESH_TOKEN_SECRET!) as { userId: string; type: string }
}