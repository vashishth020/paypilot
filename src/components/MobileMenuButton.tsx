import { Bars3Icon, XMarkIcon } from '@heroicons/react/24/outline'

interface MobileMenuButtonProps {
  onClick: () => void
  isOpen?: boolean
}

export function MobileMenuButton({ onClick, isOpen }: MobileMenuButtonProps) {
  return (
    <button
      onClick={onClick}
      className="p-2 rounded-lg text-navy-600 hover:bg-navy-100 hover:text-navy-900 transition-colors"
      aria-expanded={isOpen}
      aria-controls="mobile-menu"
      aria-label={isOpen ? 'Close menu' : 'Open menu'}
    >
      {isOpen ? (
        <XMarkIcon className="w-6 h-6" aria-hidden="true" />
      ) : (
        <Bars3Icon className="w-6 h-6" aria-hidden="true" />
      )}
    </button>
  )
}