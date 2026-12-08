import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import {
  SparklesIcon,
  DocumentTextIcon,
  ArrowPathIcon,
  ChatBubbleLeftRightIcon,
  PencilIcon,
  CheckCircleIcon
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatDate, getToneColor, getToneLabel } from '../../lib/utils'
import { Modal } from '../../components/ui/Modal'
import { toast } from 'react-hot-toast'

interface AIMessage {
  id: string
  type: string
  invoice?: { id: string; invoiceNumber: string }
  client?: { id: string; name: string }
  prompt: string
  generatedText: string
  editedText?: string
  tone: string
  status: string
  tokensUsed?: number
  model?: string
  createdAt: string
  sentAt?: string
}

interface InvoiceOption {
  id: string
  invoiceNumber: string
  client: { name: string }
  amount: number
  currency: string
  dueDate: string
  status: string
}

export function AIRemindersPage() {
  const [activeTab, setActiveTab] = useState<'generate' | 'history' | 'reply'>('generate')
  const [invoices, setInvoices] = useState<InvoiceOption[]>([])
  const [messages, setMessages] = useState<AIMessage[]>([])
  const [generating, setGenerating] = useState(false)
  const [previewModalOpen, setPreviewModalOpen] = useState(false)
  const [previewMessage, setPreviewMessage] = useState<string>('')
  const [previewId, setPreviewId] = useState<string | null>(null)

  const generateForm = useForm({
    defaultValues: {
      invoiceId: '',
      tone: 'PROFESSIONAL',
      customInstructions: '',
    },
  })

  const replyForm = useForm({
    defaultValues: {
      clientMessage: '',
      classification: 'NO_COMMITMENT',
      tone: 'PROFESSIONAL',
    },
  })

  useEffect(() => {
    fetchInvoices()
    fetchMessages()
  }, [])

  const fetchInvoices = async () => {
    try {
      const response = await api.get<{ data: { invoices: InvoiceOption[] } }>('/invoices', { limit: 50, status: 'SENT,PENDING,OVERDUE,PARTIALLY_PAID' })
      setInvoices(response.data.invoices)
    } catch {}
  }

  const fetchMessages = async () => {
    try {
      const response = await api.get<{ data: { messages: AIMessage[] } }>('/ai/messages', { limit: 20 })
      setMessages(response.data.messages)
    } catch {}
  }

  const handleGenerateReminder = async (data: any) => {
    setGenerating(true)
    try {
      const response = await api.post<{ data: { message: string; aiMessageId: string } }>('/ai/generate-reminder', data)
      toast.success('Reminder generated')
      setPreviewMessage(response.data.message)
      setPreviewId(response.data.aiMessageId)
      setPreviewModalOpen(true)
      fetchMessages()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to generate reminder')
    } finally {
      setGenerating(false)
    }
  }

  const handleClassify = async (data: any) => {
    try {
      const response = await api.post<{ data: { classification: string } }>('/ai/classify-response', { clientMessage: data.clientMessage })
      replyForm.setValue('classification', response.data.classification)
      toast.success(`Classified as: ${response.data.classification}`)
    } catch {
      toast.error('Failed to classify')
    }
  }

  const handleGenerateReply = async (data: any) => {
    setGenerating(true)
    try {
      const response = await api.post<{ data: { message: string; aiMessageId: string } }>('/ai/generate-reply', data)
      toast.success('Reply suggestion generated')
      setPreviewMessage(response.data.message)
      setPreviewId(response.data.aiMessageId)
      setPreviewModalOpen(true)
      fetchMessages()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to generate reply')
    } finally {
      setGenerating(false)
    }
  }

  const handleSaveMessage = async (finalText: string) => {
    if (!previewId) return
    try {
      await api.patch(`/ai/messages/${previewId}`, { editedText: finalText, status: 'APPROVED' })
      toast.success('Message saved')
      setPreviewModalOpen(false)
      fetchMessages()
    } catch {
      toast.error('Failed to save message')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-navy-900 flex items-center gap-2">
          <SparklesIcon className="w-7 h-7 text-violet-600" />
          AI Payment Assistant
        </h1>
        <p className="text-navy-600 mt-1">Generate personalized reminders and reply suggestions with AI</p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-navy-200">
        <button onClick={() => setActiveTab('generate')} className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'generate' ? 'border-violet-600 text-violet-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}>
          <DocumentTextIcon className="w-4 h-4 inline mr-1" /> Generate Reminder
        </button>
        <button onClick={() => setActiveTab('reply')} className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'reply' ? 'border-violet-600 text-violet-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}>
          <ChatBubbleLeftRightIcon className="w-4 h-4 inline mr-1" /> Reply Assistant
        </button>
        <button onClick={() => setActiveTab('history')} className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'history' ? 'border-violet-600 text-violet-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}>
          <ArrowPathIcon className="w-4 h-4 inline mr-1" /> History
        </button>
      </div>

      {activeTab === 'generate' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Form */}
          <div className="card p-6">
            <h3 className="text-lg font-semibold text-navy-900 mb-4">Generate Payment Reminder</h3>
            <form onSubmit={generateForm.handleSubmit(handleGenerateReminder)} className="space-y-4">
              <div>
                <label className="label">Select Invoice *</label>
                <select {...generateForm.register('invoiceId', { required: 'Please select an invoice' })} className="input">
                  <option value="">Choose an invoice...</option>
                  {invoices.map(inv => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} - {inv.client.name} ({inv.amount.toLocaleString()} {inv.currency}) - Due: {formatDate(inv.dueDate)}
                    </option>
                  ))}
                </select>
                {generateForm.formState.errors.invoiceId && <p className="mt-1 text-sm text-danger-600">Please select an invoice</p>}
              </div>
              <div>
                <label className="label">Tone *</label>
                <select {...generateForm.register('tone')} className="input">
                  <option value="FRIENDLY">Friendly</option>
                  <option value="PROFESSIONAL">Professional</option>
                  <option value="FIRM">Firm</option>
                  <option value="FINAL_NOTICE">Final Notice</option>
                </select>
              </div>
              <div>
                <label className="label">Custom Instructions (optional)</label>
                <textarea {...generateForm.register('customInstructions')} className="input" rows={3} placeholder="e.g., Mention the late fee policy, offer payment plan options, reference previous conversation..." />
              </div>
              <button type="submit" disabled={generating || invoices.length === 0} className="btn-primary w-full">
                {generating ? <><span className="animate-spin mr-2">⏳</span>Generating...</> : 'Generate Reminder'}
              </button>
            </form>
          </div>

          {/* Preview */}
          <div className="card p-6">
            <h3 className="text-lg font-semibold text-navy-900 mb-4">How it works</h3>
            <div className="space-y-4 text-navy-600">
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center flex-shrink-0">
                  <SparklesIcon className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="font-medium">Select invoice</p>
                  <p className="text-sm">Choose an overdue or upcoming invoice</p>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center flex-shrink-0">
                  <DocumentTextIcon className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="font-medium">Choose tone</p>
                  <p className="text-sm">Friendly, Professional, Firm, or Final Notice</p>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center flex-shrink-0">
                  <SparklesIcon className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="font-medium">AI generates reminder</p>
                  <p className="text-sm">Personalized with invoice details</p>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center flex-shrink-0">
                  <PencilIcon className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="font-medium">Review & edit</p>
                  <p className="text-sm">Edit the message before sending</p>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center flex-shrink-0">
                  <CheckCircleIcon className="w-5 h-5 text-success-600" />
                </div>
                <div>
                  <p className="font-medium">Send or save</p>
                  <p className="text-sm">Send immediately or save for later</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'reply' && (
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-navy-900 mb-4">Reply Assistant</h3>
          <form onSubmit={replyForm.handleSubmit(handleGenerateReply)} className="space-y-4 max-w-2xl">
            <div>
              <label className="label">Client Message *</label>
              <textarea {...replyForm.register('clientMessage', { required: 'Message is required' })} className="input" rows={4} placeholder="Paste the client's reply here..." />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Classification</label>
                <select {...replyForm.register('classification')} className="input" disabled>
                  <option value="PAYMENT_PROMISED">Payment Promised</option>
                  <option value="PAYMENT_DISPUTE">Payment Dispute</option>
                  <option value="EXTENSION_REQUEST">Extension Request</option>
                  <option value="INVOICE_CLARIFICATION">Invoice Clarification</option>
                  <option value="NO_COMMITMENT">No Commitment</option>
                </select>
              </div>
              <div>
                <label className="label">Tone</label>
                <select {...replyForm.register('tone')} className="input">
                  <option value="FRIENDLY">Friendly</option>
                  <option value="PROFESSIONAL">Professional</option>
                  <option value="FIRM">Firm</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => handleClassify(replyForm.getValues())} className="btn-secondary">
                Classify Message
              </button>
              <button type="submit" disabled={generating} className="btn-primary">
                {generating ? 'Generating...' : 'Generate Reply'}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="card">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Invoice/Client</th>
                  <th>Tone</th>
                  <th>Status</th>
                  <th>Tokens</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {messages.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-500">No AI messages generated yet</td></tr>
                ) : (
                  messages.map(msg => (
                    <tr key={msg.id}>
                      <td><span className="badge badge-violet">{msg.type}</span></td>
                      <td>{msg.invoice?.invoiceNumber || msg.client?.name || 'N/A'}</td>
                      <td><span className={`badge ${getToneColor(msg.tone)}`}>{getToneLabel(msg.tone)}</span></td>
                      <td><span className={`badge badge-${msg.status === 'SENT' ? 'success' : msg.status === 'EDITED' ? 'warning' : msg.status === 'APPROVED' ? 'blue' : 'gray'}`}>{msg.status}</span></td>
                      <td>{msg.tokensUsed || '-'}</td>
                      <td>{formatDate(msg.createdAt)}</td>
                      <td>
                        <button onClick={() => { setPreviewMessage(msg.editedText || msg.generatedText); setPreviewId(msg.id); setPreviewModalOpen(true); }} className="btn-ghost btn-sm p-2"><PencilIcon className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={previewModalOpen} onClose={() => { setPreviewModalOpen(false); setPreviewId(null); }} title="Preview & Edit" size="xl">
        <div className="space-y-4">
          <textarea value={previewMessage} onChange={e => setPreviewMessage(e.target.value)} className="input h-96 font-mono text-sm" placeholder="Edit the message..." />
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button onClick={() => { setPreviewModalOpen(false); setPreviewId(null); }} className="btn-secondary">Cancel</button>
            <button onClick={() => handleSaveMessage(previewMessage)} className="btn-primary">Save & Approve</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}