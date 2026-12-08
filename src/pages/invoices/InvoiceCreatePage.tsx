import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

export function InvoiceCreatePage() {
  const navigate = useNavigate()

  useEffect(() => {
    // Redirect to invoices page with modal - the InvoicesPage handles creation
    navigate('/invoices', { replace: true, state: { openCreate: true } })
  }, [navigate])

  return null
}