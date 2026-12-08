import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import {
  PlusIcon,
  BellIcon,
  TrashIcon,
  PencilIcon,
  ClockIcon
} from '@heroicons/react/24/outline'
import { api } from '../../lib/api'
import { formatDateTime, getToneColor, getToneLabel } from '../../lib/utils'
import { PageLoading } from '../../components/ui/LoadingSpinner'
import { Modal } from '../../components/ui/Modal'
import { toast } from 'react-hot-toast'

interface ReminderRule {
  id: string
  name: string
  triggerType: string
  triggerValue: number
  tone: string
  template: string
  isActive: boolean
  sendTime: string
  businessDaysOnly: boolean
  maxRetries: number
}

interface ReminderJob {
  id: string
  invoice: { invoiceNumber: string; client: { name: string } }
  rule: { name: string; tone: string }
  scheduledFor: string
  status: string
  attempts: number
}

export function RemindersPage() {
  const [activeTab, setActiveTab] = useState<'rules' | 'jobs'>('rules')
  const [rules, setRules] = useState<ReminderRule[]>([])
  const [jobs, setJobs] = useState<ReminderJob[]>([])
  const [loading, setLoading] = useState(true)
  const [ruleModalOpen, setRuleModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<ReminderRule | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm<Partial<ReminderRule>>()

  useEffect(() => {
    fetchRules()
    fetchJobs()
  }, [])

  const fetchRules = async () => {
    try {
      const response = await api.get<{ data: { rules: ReminderRule[] } }>('/reminders/rules')
      setRules(response.data.rules)
    } catch {
      toast.error('Failed to load reminder rules')
    } finally {
      setLoading(false)
    }
  }

  const fetchJobs = async () => {
    try {
      const response = await api.get<{ data: { jobs: ReminderJob[] } }>('/reminders/jobs', { limit: 50 })
      setJobs(response.data.jobs)
    } catch {}
  }

  const openCreateRuleModal = () => {
    setEditingRule(null)
    reset({
      name: '',
      triggerType: 'AFTER_DUE',
      triggerValue: 3,
      tone: 'PROFESSIONAL',
      template: '',
      isActive: true,
      sendTime: '09:00',
      businessDaysOnly: true,
      maxRetries: 3,
    })
    setRuleModalOpen(true)
  }

  const openEditRuleModal = (rule: ReminderRule) => {
    setEditingRule(rule)
    setValue('name', rule.name)
    setValue('triggerType', rule.triggerType)
    setValue('triggerValue', rule.triggerValue)
    setValue('tone', rule.tone)
    setValue('template', rule.template)
    setValue('isActive', rule.isActive)
    setValue('sendTime', rule.sendTime)
    setValue('businessDaysOnly', rule.businessDaysOnly)
    setValue('maxRetries', rule.maxRetries)
    setRuleModalOpen(true)
  }

  const onSubmitRule = async (data: any) => {
    setSubmitting(true)
    try {
      if (editingRule) {
        await api.patch(`/reminders/rules/${editingRule.id}`, data)
        toast.success('Rule updated')
      } else {
        await api.post('/reminders/rules', data)
        toast.success('Rule created')
      }
      setRuleModalOpen(false)
      fetchRules()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save rule')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleRule = async (rule: ReminderRule) => {
    try {
      await api.patch(`/reminders/rules/${rule.id}/toggle`, {})
      fetchRules()
    } catch {
      toast.error('Failed to toggle rule')
    }
  }

  const deleteRule = async (rule: ReminderRule) => {
    if (!confirm(`Delete "${rule.name}"?`)) return
    try {
      await api.delete(`/reminders/rules/${rule.id}`)
      toast.success('Rule deleted')
      fetchRules()
    } catch {
      toast.error('Failed to delete rule')
    }
  }

  const getTriggerLabel = (type: string, value: number) => {
    switch (type) {
      case 'BEFORE_DUE': return `${value} day${value !== 1 ? 's' : ''} before due`
      case 'ON_DUE': return 'On due date'
      case 'AFTER_DUE': return `${value} day${value !== 1 ? 's' : ''} after due`
      default: return type
    }
  }

  if (loading) return <PageLoading />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Reminders</h1>
          <p className="text-navy-600 mt-1">Automated payment reminder schedules</p>
        </div>
        {activeTab === 'rules' && (
          <button onClick={openCreateRuleModal} className="btn-primary">
            <PlusIcon className="w-5 h-5" />
            Add Rule
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-navy-200">
        <button onClick={() => setActiveTab('rules')} className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'rules' ? 'border-blue-600 text-blue-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}>
          <BellIcon className="w-4 h-4 inline mr-1" /> Rules
        </button>
        <button onClick={() => setActiveTab('jobs')} className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'jobs' ? 'border-blue-600 text-blue-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}>
          <ClockIcon className="w-4 h-4 inline mr-1" /> Scheduled Jobs
        </button>
      </div>

      {activeTab === 'rules' && (
        <div className="card">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Trigger</th>
                  <th>Tone</th>
                  <th>Send Time</th>
                  <th>Business Days</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rules.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-500">No reminder rules yet. Create your first rule to automate reminders.</td></tr>
                ) : (
                  rules.map(rule => (
                    <tr key={rule.id}>
                      <td className="font-medium">{rule.name}</td>
                      <td>{getTriggerLabel(rule.triggerType, rule.triggerValue)}</td>
                      <td><span className={`badge ${getToneColor(rule.tone)}`}>{getToneLabel(rule.tone)}</span></td>
                      <td>{rule.sendTime}</td>
                      <td>{rule.businessDaysOnly ? 'Yes' : 'No'}</td>
                      <td>
                        <button onClick={() => toggleRule(rule)} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${rule.isActive ? 'bg-blue-600' : 'bg-navy-200'}`}>
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${rule.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
                        </button>
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          <button onClick={() => openEditRuleModal(rule)} className="btn-ghost btn-sm p-2"><PencilIcon className="w-4 h-4" /></button>
                          <button onClick={() => deleteRule(rule)} className="btn-ghost btn-sm p-2 text-danger-600 hover:bg-danger-50"><TrashIcon className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'jobs' && (
        <div className="card">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Client</th>
                  <th>Rule</th>
                  <th>Tone</th>
                  <th>Scheduled</th>
                  <th>Status</th>
                  <th>Attempts</th>
                </tr>
              </thead>
              <tbody>
                {jobs.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-500">No scheduled reminder jobs</td></tr>
                ) : (
                  jobs.map(job => (
                    <tr key={job.id}>
                      <td>{job.invoice.invoiceNumber}</td>
                      <td>{job.invoice.client.name}</td>
                      <td>{job.rule.name}</td>
                      <td><span className={`badge ${getToneColor(job.rule.tone)}`}>{getToneLabel(job.rule.tone)}</span></td>
                      <td>{formatDateTime(job.scheduledFor)}</td>
                      <td><span className={`badge badge-${job.status === 'SENT' ? 'success' : job.status === 'FAILED' ? 'danger' : job.status === 'CANCELLED' ? 'gray' : 'warning'}`}>{job.status}</span></td>
                      <td>{job.attempts}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={ruleModalOpen} onClose={() => setRuleModalOpen(false)} title={editingRule ? 'Edit Rule' : 'Create Rule'} size="lg">
        <form onSubmit={handleSubmit(onSubmitRule)} className="space-y-4">
          <div>
            <label className="label">Name *</label>
            <input {...register('name', { required: 'Name is required' })} className="input" />
            {errors.name && <p className="mt-1 text-sm text-danger-600">{errors.name.message}</p>}
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">Trigger Type *</label>
              <select {...register('triggerType')} className="input">
                <option value="BEFORE_DUE">Before Due</option>
                <option value="ON_DUE">On Due Date</option>
                <option value="AFTER_DUE">After Due</option>
              </select>
            </div>
            <div>
              <label className="label">Trigger Value (days) *</label>
              <input type="number" min="0" max="90" {...register('triggerValue', { required: 'Required', valueAsNumber: true })} className="input" />
            </div>
            <div>
              <label className="label">Tone *</label>
              <select {...register('tone')} className="input">
                <option value="FRIENDLY">Friendly</option>
                <option value="PROFESSIONAL">Professional</option>
                <option value="FIRM">Firm</option>
                <option value="FINAL_NOTICE">Final Notice</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Template *</label>
            <textarea {...register('template', { required: 'Template is required' })} className="input" rows={6} placeholder="Use placeholders: {{clientName}}, {{invoiceNumber}}, {{amount}}, {{dueDate}}, {{daysOverdue}}, {{businessName}}, {{paymentInstructions}}" />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">Send Time</label>
              <input type="time" {...register('sendTime')} className="input" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" {...register('businessDaysOnly')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                Business days only
              </label>
            </div>
            <div>
              <label className="label">Max Retries</label>
              <input type="number" min="1" max="10" {...register('maxRetries', { valueAsNumber: true })} className="input" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" {...register('isActive')} id="isActive" className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
            <label htmlFor="isActive" className="text-sm text-navy-700">Active</label>
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-navy-200">
            <button type="button" onClick={() => setRuleModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">{submitting ? 'Saving...' : (editingRule ? 'Save Changes' : 'Create Rule')}</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}