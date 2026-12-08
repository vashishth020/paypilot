export function formatCurrency(amount: number, currency = 'USD', locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount)
}

export function formatDate(date: string | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(new Date(date))
}

export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(date))
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    DRAFT: 'gray',
    SENT: 'blue',
    PENDING: 'violet',
    OVERDUE: 'danger',
    PARTIALLY_PAID: 'warning',
    PAID: 'success',
    CANCELLED: 'gray',
  }
  return colors[status] || 'gray'
}

export function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    DRAFT: 'Draft',
    SENT: 'Sent',
    PENDING: 'Pending',
    OVERDUE: 'Overdue',
    PARTIALLY_PAID: 'Partially Paid',
    PAID: 'Paid',
    CANCELLED: 'Cancelled',
  }
  return labels[status] || status
}

export function getToneColor(tone: string): string {
  const colors: Record<string, string> = {
    FRIENDLY: 'bg-blue-100 text-blue-700',
    PROFESSIONAL: 'bg-violet-100 text-violet-700',
    FIRM: 'bg-warning-100 text-warning-700',
    FINAL_NOTICE: 'bg-danger-100 text-danger-700',
  }
  return colors[tone] || 'bg-navy-100 text-navy-700'
}

export function getToneLabel(tone: string): string {
  const labels: Record<string, string> = {
    FRIENDLY: 'Friendly',
    PROFESSIONAL: 'Professional',
    FIRM: 'Firm',
    FINAL_NOTICE: 'Final Notice',
  }
  return labels[tone] || tone
}

export function getPaymentMethodLabel(method: string): string {
  const labels: Record<string, string> = {
    STRIPE: 'Stripe',
    BANK_TRANSFER: 'Bank Transfer',
    CASH: 'Cash',
    CHECK: 'Check',
    WIRE: 'Wire Transfer',
    OTHER: 'Other',
  }
  return labels[method] || method
}

export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ')
}

export function generateId(): string {
  return Math.random().toString(36).substring(2, 15)
}

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout)
    timeout = setTimeout(() => func(...args), wait)
  }
}