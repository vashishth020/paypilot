// Email Service for PayPilot
// Uses Resend for transactional emails

import { Resend } from 'resend'
import { prisma } from '../index.js'

const resend = new Resend(process.env.RESEND_API_KEY)

const FROM_EMAIL = process.env.EMAIL_FROM || 'PayPilot <noreply@paypilot.app>'
const REPLY_TO = process.env.EMAIL_REPLY_TO || 'support@paypilot.app'
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173'

interface EmailOptions {
  to: string
  subject: string
  html: string
  text?: string
  tags?: Array<{ name: string; value: string }>
}

export async function sendEmail(options: EmailOptions): Promise<{ id: string } | null> {
  try {
    const result = await resend.emails.send({
      from: FROM_EMAIL,
      replyTo: REPLY_TO,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      tags: options.tags,
    })
    return { id: result.data?.id || '' }
  } catch (error) {
    console.error('Email send error:', error)
    return null
  }
}

export async function sendVerificationEmail(email: string, token: string): Promise<void> {
  const verifyUrl = `${CLIENT_URL}/verify-email?token=${token}`

  await sendEmail({
    to: email,
    subject: 'Verify your PayPilot account',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1f2e; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: #f8fafc; border-radius: 12px; padding: 40px;">
            <h1 style="color: #1d4ed8; margin: 0 0 24px;">Welcome to PayPilot</h1>
            <p style="font-size: 16px; margin: 0 0 24px;">Thanks for signing up! Please verify your email address to get started.</p>
            <a href="${verifyUrl}" style="display: inline-block; background: #1d4ed8; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600;">Verify Email</a>
            <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">Or copy this link: ${verifyUrl}</p>
            <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">This link expires in 24 hours.</p>
          </div>
        </body>
      </html>
    `,
    tags: [{ name: 'type', value: 'verification' }],
  })
}

export async function sendPasswordResetEmail(email: string, token: string): Promise<void> {
  const resetUrl = `${CLIENT_URL}/reset-password?token=${token}`

  await sendEmail({
    to: email,
    subject: 'Reset your PayPilot password',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1f2e; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: #f8fafc; border-radius: 12px; padding: 40px;">
            <h1 style="color: #1d4ed8; margin: 0 0 24px;">Reset Your Password</h1>
            <p style="font-size: 16px; margin: 0 0 24px;">You requested a password reset. Click the button below to create a new password.</p>
            <a href="${resetUrl}" style="display: inline-block; background: #1d4ed8; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600;">Reset Password</a>
            <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">Or copy this link: ${resetUrl}</p>
            <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">This link expires in 1 hour. If you didn't request this, please ignore this email.</p>
          </div>
        </body>
      </html>
    `,
    tags: [{ name: 'type', value: 'password_reset' }],
  })
}

export async function sendInvoiceReminder(
  to: string,
  subject: string,
  html: string,
  text: string,
  invoiceId: string,
  organizationId: string
): Promise<{ id: string } | null> {
  const result = await sendEmail({
    to,
    subject,
    html,
    text,
    tags: [
      { name: 'type', value: 'reminder' },
      { name: 'invoice_id', value: invoiceId },
      { name: 'organization_id', value: organizationId },
    ],
  })

  // Log email
  if (result) {
    await prisma.emailLog.create({
      data: {
        organizationId,
        invoiceId,
        to,
        subject,
        body: html,
        status: 'SENT',
        provider: 'RESEND',
        providerId: result.id,
        sentAt: new Date(),
      },
    })
  }

  return result
}

export async function sendInvoiceEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
  invoiceId: string,
  organizationId: string
): Promise<{ id: string } | null> {
  const result = await sendEmail({
    to,
    subject,
    html,
    text,
    tags: [
      { name: 'type', value: 'invoice' },
      { name: 'invoice_id', value: invoiceId },
      { name: 'organization_id', value: organizationId },
    ],
  })

  if (result) {
    await prisma.emailLog.create({
      data: {
        organizationId,
        invoiceId,
        to,
        subject,
        body: html,
        status: 'SENT',
        provider: 'RESEND',
        providerId: result.id,
        sentAt: new Date(),
      },
    })
  }

  return result
}

export async function sendPaymentConfirmation(
  to: string,
  invoiceNumber: string,
  amount: number,
  currency: string,
  organizationName: string
): Promise<void> {
  const formattedAmount = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)

  await sendEmail({
    to,
    subject: `Payment Confirmation - Invoice ${invoiceNumber}`,
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1a1f2e; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: #f0fdf4; border-radius: 12px; padding: 40px; border: 1px solid #bbf7d0;">
            <h1 style="color: #16a34a; margin: 0 0 24px;">Payment Received ✓</h1>
            <p style="font-size: 16px; margin: 0 0 16px;">Thank you for your payment!</p>
            <div style="background: white; border-radius: 8px; padding: 20px; margin: 24px 0;">
              <p style="margin: 0 0 8px;"><strong>Invoice:</strong> ${invoiceNumber}</p>
              <p style="margin: 0 0 8px;"><strong>Amount:</strong> ${formattedAmount}</p>
              <p style="margin: 0;"><strong>From:</strong> ${organizationName}</p>
            </div>
            <p style="font-size: 14px; color: #64748b; margin: 24px 0 0;">This confirms your payment has been processed successfully.</p>
          </div>
        </body>
      </html>
    `,
    tags: [{ name: 'type', value: 'payment_confirmation' }],
  })
}

// Render reminder template with placeholders
export function renderReminderTemplate(
  template: string,
  data: {
    clientName: string
    invoiceNumber: string
    amount: string
    dueDate: string
    daysOverdue: number
    businessName: string
    paymentInstructions: string
  }
): { html: string; text: string } {
  const replacements: Record<string, string> = {
    '{{clientName}}': data.clientName,
    '{{invoiceNumber}}': data.invoiceNumber,
    '{{amount}}': data.amount,
    '{{dueDate}}': data.dueDate,
    '{{daysOverdue}}': String(data.daysOverdue),
    '{{businessName}}': data.businessName,
    '{{paymentInstructions}}': data.paymentInstructions,
  }

  let html = template
  let text = template

  for (const [placeholder, value] of Object.entries(replacements)) {
    const regex = new RegExp(placeholder.replace(/[{}]/g, '\\$&'), 'g')
    html = html.replace(regex, value)
    text = text.replace(regex, value)
  }

  // Convert line breaks to HTML
  html = html.replace(/\n/g, '<br>')

  return { html, text }
}