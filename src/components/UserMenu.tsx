import { useState, useRef, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import {
  UserCircleIcon,
  Cog6ToothIcon,
  ShieldCheckIcon,
  ArrowRightOnRectangleIcon
} from '@heroicons/react/24/outline'

export function UserMenu() {
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleLogout = () => {
    signOut()
    setOpen(false)
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen(!open)}
        className="p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 hover:text-navy-700 transition-colors"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="User menu"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
        </svg>
      </button>

      {open && (
        <div className="dropdown right-0 mt-2 w-48">
          <div className="px-4 py-2 border-b border-navy-200">
            <p className="text-sm font-medium text-navy-900 truncate">{user?.firstName} {user?.lastName}</p>
            <p className="text-xs text-navy-500 truncate">{user?.email}</p>
          </div>

          <a href="/settings" className="dropdown-item" onClick={() => setOpen(false)}>
            <UserCircleIcon className="w-5 h-5" aria-hidden="true" />
            Profile
          </a>

          <a href="/settings/billing" className="dropdown-item" onClick={() => setOpen(false)}>
            <ShieldCheckIcon className="w-5 h-5" aria-hidden="true" />
            Subscription
          </a>

          <a href="/settings" className="dropdown-item" onClick={() => setOpen(false)}>
            <Cog6ToothIcon className="w-5 h-5" aria-hidden="true" />
            Settings
          </a>

          <div className="border-t border-navy-200" />

          <button
            onClick={handleLogout}
            className="dropdown-item w-full text-left text-danger-600 hover:bg-danger-50"
          >
            <ArrowRightOnRectangleIcon className="w-5 h-5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}