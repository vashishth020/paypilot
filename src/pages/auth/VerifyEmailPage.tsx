import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../lib/api'
import toast from 'react-hot-toast'

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [email, setEmail] = useState('')
  const token = searchParams.get('token')

  useEffect(() => {
    const verify = async () => {
      if (!token) {
        setStatus('error')
        return
      }

      try {
        const response = await api.post<{ data?: { user?: { email?: string } }; user?: { email?: string } }>('/auth/verify-email', { token })
        const data = (response as any).data || response
        setEmail(data.user?.email || '')
        setStatus('success')
      } catch {
        setStatus('error')
      }
    }

    verify()
  }, [token])

  const handleResend = async () => {
    if (!email) return
    try {
      await api.post('/auth/resend-verification', { email })
      toast.success('Verification email sent')
    } catch {
      toast.error('Failed to send verification email')
    }
  }

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center py-12 px-4">
        <div className="max-w-md w-full text-center">
          <svg className="w-10 h-10 text-blue-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h2 className="text-2xl font-bold text-navy-900 mb-2">Verifying your email</h2>
          <p className="text-navy-600">Please wait while we verify your email address</p>
          <div className="mt-6 flex justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent" />
          </div>
        </div>
      </div>
    )
  }

  if (status === 'success') {
    return (
      <div className="min-h-screen flex items-center justify-center py-12 px-4">
        <div className="max-w-md w-full text-center">
          <div className="w-16 h-16 bg-success-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-success-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-navy-900 mb-2">Email verified!</h2>
          <p className="text-navy-600 mb-6">Your email has been successfully verified. You can now sign in to your account.</p>
          <Link to="/login" className="btn-primary inline-block">Sign in</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4">
      <div className="max-w-md w-full text-center">
        <div className="w-16 h-16 bg-danger-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-danger-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-navy-900 mb-2">Verification failed</h2>
        <p className="text-navy-600 mb-6">This verification link is invalid or has expired.</p>
        <div className="space-y-3">
          <Link to="/login" className="btn-primary inline-block">Sign in</Link>
          {email && (
            <button onClick={handleResend} className="btn-secondary inline-block">
              Resend verification email
            </button>
          )}
        </div>
      </div>
    </div>
  )
}