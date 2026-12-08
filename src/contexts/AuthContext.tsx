import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { useAuth as useClerkAuth, useUser, useOrganization } from '@clerk/react'
import { initializeApi } from '../lib/api'

interface User {
  id: string
  clerkUserId: string
  email: string
  firstName: string | null
  lastName: string | null
  imageUrl: string | null
  phoneNumber: string | null
  emailVerified: boolean
  lastSignInAt: number | null
  createdAt: number
  updatedAt: number
}

interface Organization {
  id: string
  clerkOrgId: string
  name: string
  slug: string
  logoUrl: string | null
  country: string
  currency: string
  timezone: string
  businessType: string
  reminderTone: string
  emailSenderName: string | null
  emailSenderAddress: string | null
  defaultPaymentTerms: number
  createdAt: number
  updatedAt: number
}

interface Membership {
  id: string
  organizationId: string
  userId: string
  role: string
  createdAt: number
  updatedAt: number
}

interface Subscription {
  id: string
  plan: string
  status: string
  currentPeriodEnd: string
  cancelAtPeriodEnd: boolean
  stripeSubscriptionId?: string
}

interface AuthContextType {
  user: User | null
  organization: Organization | null
  membership: Membership | null
  subscription: Subscription | null
  isLoading: boolean
  isSignedIn: boolean
  signIn: () => void
  signUp: () => void
  signOut: () => void
  updateUser: (data: Partial<User>) => void
  updateOrganization: (data: Partial<Organization>) => void
  updateSubscription: (data: Partial<Subscription>) => void
}

const AuthContext = createContext<AuthContextType | null>(null)

function toTimestamp(date: Date | string | null | undefined): number | null {
  if (!date) return null
  const d = date instanceof Date ? date : new Date(date)
  return isNaN(d.getTime()) ? null : d.getTime()
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn: clerkIsSignedIn, getToken } = useClerkAuth()
  const isSignedIn = clerkIsSignedIn ?? false
  const { user: clerkUser } = useUser()
  const { organization: clerkOrg, membership: clerkMembership } = useOrganization()
  const [user, setUser] = useState<User | null>(null)
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [membership, setMembership] = useState<Membership | null>(null)
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Subscription will be loaded from API when needed
  useEffect(() => {
    if (isSignedIn && organization) {
      // Subscription sync can be added here if needed
    }
  }, [isSignedIn, organization])

  // Initialize API with Clerk token getter
  useEffect(() => {
    initializeApi(getToken)
  }, [getToken])

  // Sync user data when Clerk user changes
  useEffect(() => {
    if (isLoaded && isSignedIn && clerkUser) {
      setUser({
        id: clerkUser.id,
        clerkUserId: clerkUser.id,
        email: clerkUser.primaryEmailAddress?.emailAddress || '',
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
        imageUrl: clerkUser.imageUrl,
        phoneNumber: clerkUser.primaryPhoneNumber?.phoneNumber || null,
        emailVerified: clerkUser.primaryEmailAddress?.verification?.status === 'verified',
        lastSignInAt: toTimestamp(clerkUser.lastSignInAt),
        createdAt: toTimestamp(clerkUser.createdAt) || Date.now(),
        updatedAt: toTimestamp(clerkUser.updatedAt) || Date.now(),
      })
    } else {
      setUser(null)
    }
  }, [isLoaded, isSignedIn, clerkUser])

  // Sync organization data
  useEffect(() => {
    if (clerkOrg) {
      setOrganization({
        id: clerkOrg.id,
        clerkOrgId: clerkOrg.id,
        name: clerkOrg.name,
        slug: clerkOrg.slug || '',
        logoUrl: clerkOrg.imageUrl || null,
        country: 'US',
        currency: 'USD',
        timezone: 'UTC',
        businessType: 'FREELANCER',
        reminderTone: 'PROFESSIONAL',
        emailSenderName: null,
        emailSenderAddress: null,
        defaultPaymentTerms: 30,
        createdAt: toTimestamp(clerkOrg.createdAt) || Date.now(),
        updatedAt: toTimestamp(clerkOrg.updatedAt) || Date.now(),
      })
    } else {
      setOrganization(null)
    }
  }, [clerkOrg])

  // Sync membership
  useEffect(() => {
    if (clerkMembership) {
      setMembership({
        id: clerkMembership.id,
        organizationId: clerkMembership.organization?.id || '',
        userId: clerkMembership.publicUserData?.userId || '',
        role: clerkMembership.role,
        createdAt: toTimestamp(clerkMembership.createdAt) || Date.now(),
        updatedAt: toTimestamp(clerkMembership.updatedAt) || Date.now(),
      })
    } else {
      setMembership(null)
    }
  }, [clerkMembership])

  // Loading completes when Clerk is loaded
  useEffect(() => {
    if (isLoaded) {
      setIsLoading(false)
    }
  }, [isLoaded])

  const updateUser = useCallback((data: Partial<User>) => {
    setUser((prev: User | null) => prev ? { ...prev, ...data } : null)
  }, [])

  const updateOrganization = useCallback((data: Partial<Organization>) => {
    setOrganization((prev: Organization | null) => prev ? { ...prev, ...data } : null)
  }, [])

  const updateSubscription = useCallback((data: Partial<Subscription>) => {
    setSubscription((prev: Subscription | null) => prev ? { ...prev, ...data } : null)
  }, [])

  // Clerk handles redirect via URL params, we just navigate
  const signIn = useCallback(() => {
    window.location.href = '/sign-in?redirect_url=/dashboard'
  }, [])

  const signUp = useCallback(() => {
    window.location.href = '/sign-up?redirect_url=/dashboard'
  }, [])

  const signOut = useCallback(() => {
    window.location.href = '/sign-out?redirect_url=/'
  }, [])

  return (
    <AuthContext.Provider value={{
      user,
      organization,
      membership,
      subscription,
      isLoading,
      isSignedIn,
      signIn,
      signUp,
      signOut,
      updateUser,
      updateOrganization,
      updateSubscription,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}