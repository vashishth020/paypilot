import { prisma } from '../index.js'

export function calculateInvoiceTotals(items: Array<{ quantity: number; unitPrice: number }>) {
  const amount = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
  return { amount: Math.round(amount * 100) / 100 }
}

export async function generateInvoiceNumber(organizationId: string): Promise<string> {
  const year = new Date().getFullYear()
  const prefix = `INV-${year}-`

  const lastInvoice = await prisma.invoice.findFirst({
    where: {
      organizationId,
      invoiceNumber: { startsWith: prefix },
    },
    orderBy: { invoiceNumber: 'desc' },
    select: { invoiceNumber: true },
  })

  let nextNumber = 1
  if (lastInvoice) {
    const lastNumber = parseInt(lastInvoice.invoiceNumber.replace(prefix, ''), 10)
    if (!isNaN(lastNumber)) {
      nextNumber = lastNumber + 1
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, '0')}`
}

export function formatCurrency(amount: number, currency: string, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount)
}

export function getInvoiceStatusColor(status: string): string {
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

export function getInvoiceStatusLabel(status: string): string {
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