import posthog from 'posthog-js'
import { useAuth } from '../contexts/AuthContext'
import { useEffect, useCallback } from 'react'

// Initialize PostHog
export function initPostHog() {
  if (typeof window !== 'undefined' && (import.meta as any).env?.VITE_POSTHOG_KEY) {
    posthog.init((import.meta as any).env.VITE_POSTHOG_KEY, {
      api_host: (import.meta as any).env?.VITE_POSTHOG_HOST || 'https://app.posthog.com',
      loaded: (posthog) => {
        if ((import.meta as any).env?.DEV) posthog.debug()
      },
      capture_pageview: true,
      capture_pageleave: true,
      persistence: 'localStorage',
      autocapture: true,
    })
  }
}

// Identify user in PostHog
export function identifyPostHogUser(user: any, organization: any) {
  if (typeof window !== 'undefined' && user) {
    posthog.identify(user.clerkUserId || user.id, {
      email: user.email,
      first_name: user.firstName,
      last_name: user.lastName,
      organization_id: organization?.id,
      organization_name: organization?.name,
      subscription_tier: organization?.subscriptionTier,
      subscription_status: organization?.subscriptionStatus,
    })

    if (organization) {
      // @ts-expect-error - posthog-js types issue
      posthog.group(organization.id, {
        name: organization.name,
        subscription_tier: organization.subscriptionTier,
        subscription_status: organization.subscriptionStatus,
      })
    }
  }
}

// Track custom events
export function trackEvent(event: string, properties?: Record<string, any>) {
  if (typeof window !== 'undefined') {
    posthog.capture(event, properties)
  }
}

// Event names for consistency
export const AnalyticsEvents = {
  // Auth
  USER_SIGNED_UP: 'user_signed_up',
  USER_SIGNED_IN: 'user_signed_in',
  USER_SIGNED_OUT: 'user_signed_out',

  // Onboarding
  ONBOARDING_STARTED: 'onboarding_started',
  ONBOARDING_COMPLETED: 'onboarding_completed',
  ORGANIZATION_CREATED: 'organization_created',

  // Clients
  CLIENT_CREATED: 'client_created',
  CLIENT_UPDATED: 'client_updated',
  CLIENT_ARCHIVED: 'client_archived',
  CLIENT_DELETED: 'client_deleted',

  // Invoices
  INVOICE_CREATED: 'invoice_created',
  INVOICE_UPDATED: 'invoice_updated',
  INVOICE_SENT: 'invoice_sent',
  INVOICE_PAID: 'invoice_paid',
  INVOICE_CANCELLED: 'invoice_cancelled',
  INVOICE_DELETED: 'invoice_deleted',
  INVOICE_PDF_GENERATED: 'invoice_pdf_generated',
  INVOICE_STRIPE_CHECKOUT_CREATED: 'invoice_stripe_checkout_created',

  // Payments
  PAYMENT_RECORDED: 'payment_recorded',
  PAYMENT_STRIPE_CHECKOUT_CREATED: 'payment_stripe_checkout_created',
  PAYMENT_RECEIVED: 'payment_received',

  // Reminders
  REMINDER_RULE_CREATED: 'reminder_rule_created',
  REMINDER_RULE_UPDATED: 'reminder_rule_updated',
  REMINDER_RULE_TOGGLED: 'reminder_rule_toggled',
  REMINDER_RULE_DELETED: 'reminder_rule_deleted',
  REMINDER_SENT: 'reminder_sent',
  REMINDER_MANUALLY_TRIGGERED: 'reminder_manually_triggered',

  // AI
  AI_REMINDER_GENERATED: 'ai_reminder_generated',
  AI_REPLY_CLASSIFIED: 'ai_reply_classified',
  AI_REPLY_GENERATED: 'ai_reply_generated',
  AI_MESSAGE_APPROVED: 'ai_message_approved',
  AI_MESSAGE_SENT: 'ai_message_sent',

  // Subscription
  SUBSCRIPTION_STARTED: 'subscription_started',
  SUBSCRIPTION_CHANGED: 'subscription_changed',
  SUBSCRIPTION_CANCELLED: 'subscription_cancelled',
  SUBSCRIPTION_REACTIVATED: 'subscription_reactivated',
  STRIPE_PORTAL_OPENED: 'stripe_portal_opened',

  // Settings
  SETTINGS_UPDATED: 'settings_updated',
  NOTIFICATION_PREFERENCES_UPDATED: 'notification_preferences_updated',
  PASSWORD_CHANGED: 'password_changed',
  TEST_EMAIL_SENT: 'test_email_sent',

  // Demo
  DEMO_CREATED: 'demo_created',
  DEMO_ACCESSED: 'demo_accessed',
}

// React hook for using analytics
export function useAnalytics() {
  const { user, organization } = useAuth()

  useEffect(() => {
    if (user && organization) {
      identifyPostHogUser(user, organization)
    }
  }, [user, organization])

  const track = useCallback((event: string, properties?: Record<string, any>) => {
    trackEvent(event, {
      ...properties,
      organization_id: organization?.id,
      user_id: user?.clerkUserId || user?.id,
    })
  }, [user, organization])

  return { track }
}

// Page view tracking
export function trackPageView(pageName: string, properties?: Record<string, any>) {
  trackEvent('$pageview', {
    page: pageName,
    ...properties,
  })
}

// Feature flag helpers
export function getFeatureFlag(flag: string): boolean {
  if (typeof window !== 'undefined') {
    return posthog.getFeatureFlag(flag) === true
  }
  return false
}

export function onFeatureFlags(callback: (flags: Record<string, any>) => void) {
  if (typeof window !== 'undefined') {
    posthog.onFeatureFlags(callback)
  }
}