import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

export function RegisterPage() {
  const { signUp } = useAuth()

  // Redirect to Clerk sign-up
  signUp()

  // This won't be reached due to redirect, but TypeScript needs a return
  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent mx-auto"></div>
        <p className="mt-4 text-navy-600">Redirecting to sign up...</p>
        <p className="text-sm text-navy-500">If not redirected, <Link to="/sign-up" className="text-blue-600 hover:underline">click here</Link></p>
      </div>
    </div>
  )
}