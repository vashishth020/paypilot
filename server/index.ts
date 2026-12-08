import 'dotenv/config'
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import { PrismaClient } from '@prisma/client'
import { errorHandler } from './middleware/errorHandler.js'
import { authMiddleware } from './middleware/auth.js'
import { organizationMiddleware } from './middleware/organization.js'
import authRoutes from './routes/auth.js'
import organizationRoutes from './routes/organization.js'
import clientRoutes from './routes/clients.js'
import invoiceRoutes from './routes/invoices.js'
import paymentRoutes from './routes/payments.js'
import reminderRoutes from './routes/reminders.js'
import aiRoutes from './routes/ai.js'
import emailRoutes from './routes/email.js'
import subscriptionRoutes from './routes/subscription.js'
import dashboardRoutes from './routes/dashboard.js'
import settingsRoutes from './routes/settings.js'
import webhookRoutes from './routes/webhooks.js'
import demoRoutes from './routes/demo.js'
import { startReminderScheduler } from './services/reminderScheduler.js'
import { startPaymentSync } from './services/paymentSync.js'

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
})

const app = express()

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "js.stripe.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "fonts.googleapis.com"],
      fontSrc: ["'self'", "fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "api.stripe.com"],
      frameSrc: ["'self'", "js.stripe.com", "hooks.stripe.com"],
    },
  },
}))

// CORS
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
}))

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
})
app.use('/api/', limiter)

// Stricter rate limiting for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { error: 'Too many authentication attempts, please try again later' },
})
app.use('/api/auth/login', authLimiter)
app.use('/api/auth/register', authLimiter)
app.use('/api/auth/forgot-password', authLimiter)

// Body parsing
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

// Raw body for Stripe webhooks
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }))

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// API Routes
app.use('/api/auth', authRoutes)
app.use('/api/organization', authMiddleware, organizationMiddleware, organizationRoutes)
app.use('/api/clients', authMiddleware, organizationMiddleware, clientRoutes)
app.use('/api/invoices', authMiddleware, organizationMiddleware, invoiceRoutes)
app.use('/api/payments', authMiddleware, organizationMiddleware, paymentRoutes)
app.use('/api/reminders', authMiddleware, organizationMiddleware, reminderRoutes)
app.use('/api/ai', authMiddleware, organizationMiddleware, aiRoutes)
app.use('/api/email', authMiddleware, organizationMiddleware, emailRoutes)
app.use('/api/subscription', authMiddleware, organizationMiddleware, subscriptionRoutes)
app.use('/api/dashboard', authMiddleware, organizationMiddleware, dashboardRoutes)
app.use('/api/settings', authMiddleware, organizationMiddleware, settingsRoutes)
app.use('/api/webhooks', webhookRoutes)
app.use('/api/demo', demoRoutes)

// Error handling
app.use(errorHandler)

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' })
})

const PORT = parseInt(process.env.PORT || '3000')

async function startServer() {
  try {
    await prisma.$connect()
    console.log('✅ Database connected')

    // Start background jobs
    startReminderScheduler()
    startPaymentSync()

    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`)
      console.log(`📝 Environment: ${process.env.NODE_ENV || 'development'}`)
    })
  } catch (error) {
    console.error('❌ Failed to start server:', error)
    process.exit(1)
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully')
  await prisma.$disconnect()
  process.exit(0)
})

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down gracefully')
  await prisma.$disconnect()
  process.exit(0)
})

startServer()