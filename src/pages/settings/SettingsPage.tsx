import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useAuth } from '../../contexts/AuthContext'
import { api } from '../../lib/api'
import { toast } from 'react-hot-toast'

interface BusinessSettings {
  name: string
  logoUrl: string
  country: string
  currency: string
  timezone: string
  businessType: string
  reminderTone: string
  emailSenderName: string
  emailSenderAddress: string
  defaultPaymentTerms: number
}

interface NotificationSettings {
  emailReminders: boolean
  emailPayments: boolean
  emailWeeklyDigest: boolean
  emailMarketing: boolean
  inAppReminders: boolean
  inAppPayments: boolean
}

export function SettingsPage() {
  const { user, organization, updateOrganization } = useAuth()
  const [activeTab, setActiveTab] = useState<'business' | 'notifications' | 'security' | 'integrations'>('business')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const businessForm = useForm<BusinessSettings>({
    defaultValues: {
      name: '',
      logoUrl: '',
      country: 'US',
      currency: 'USD',
      timezone: 'UTC',
      businessType: 'FREELANCER',
      reminderTone: 'PROFESSIONAL',
      emailSenderName: '',
      emailSenderAddress: '',
      defaultPaymentTerms: 30,
    },
  })

  const notificationForm = useForm<NotificationSettings>({
    defaultValues: {
      emailReminders: true,
      emailPayments: true,
      emailWeeklyDigest: true,
      emailMarketing: false,
      inAppReminders: true,
      inAppPayments: true,
    },
  })

  const passwordForm = useForm({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  })

  useEffect(() => {
    if (organization) {
      businessForm.reset({
        name: organization.name,
        logoUrl: organization.logoUrl || '',
        country: organization.country,
        currency: organization.currency,
        timezone: organization.timezone,
        businessType: organization.businessType,
        reminderTone: organization.reminderTone,
        emailSenderName: organization.emailSenderName || '',
        emailSenderAddress: organization.emailSenderAddress || '',
        defaultPaymentTerms: organization.defaultPaymentTerms,
      })
    }
  }, [organization])

  const handleBusinessSubmit = async (data: BusinessSettings) => {
    setSaving(true)
    try {
      await api.patch('/organization', data)
      updateOrganization(data)
      toast.success('Business settings saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const handleNotificationSubmit = async (data: NotificationSettings) => {
    setSaving(true)
    try {
      await api.patch('/settings/notifications', data)
      toast.success('Notification preferences saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const handlePasswordSubmit = async (data: any) => {
    if (data.newPassword !== data.confirmPassword) {
      toast.error('Passwords do not match')
      return
    }
    setSaving(true)
    try {
      await api.post('/settings/change-password', { currentPassword: data.currentPassword, newPassword: data.newPassword })
      toast.success('Password changed')
      passwordForm.reset()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to change password')
    } finally {
      setSaving(false)
    }
  }

  const handleTestEmail = async () => {
    if (!user) return
    setLoading(true)
    try {
      await api.post('/settings/integrations/email/test', { email: user.email })
      toast.success('Test email sent')
    } catch {
      toast.error('Failed to send test email')
    } finally {
      setLoading(false)
    }
  }

  const timezones = [
    'UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
    'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Asia/Tokyo', 'Asia/Shanghai',
    'Australia/Sydney', 'Pacific/Auckland'
  ]

  const countries = [
    { code: 'US', name: 'United States' },
    { code: 'CA', name: 'Canada' },
    { code: 'GB', name: 'United Kingdom' },
    { code: 'AU', name: 'Australia' },
    { code: 'DE', name: 'Germany' },
    { code: 'FR', name: 'France' },
    { code: 'JP', name: 'Japan' },
    { code: 'CN', name: 'China' },
    { code: 'IN', name: 'India' },
    { code: 'BR', name: 'Brazil' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">Settings</h1>
        <p className="text-navy-600 mt-1">Manage your account and organization settings</p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-navy-200">
        {[
          { id: 'business', label: 'Business', icon: null },
          { id: 'notifications', label: 'Notifications', icon: null },
          { id: 'security', label: 'Security', icon: null },
          { id: 'integrations', label: 'Integrations', icon: null },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'business' && (
        <div className="card p-6 max-w-3xl">
          <h3 className="text-lg font-semibold text-navy-900 mb-6">Business Profile</h3>
          <form onSubmit={businessForm.handleSubmit(handleBusinessSubmit)} className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Business Name *</label>
                <input {...businessForm.register('name', { required: 'Required' })} className="input" />
              </div>
              <div>
                <label className="label">Logo URL</label>
                <input {...businessForm.register('logoUrl')} className="input" placeholder="https://example.com/logo.png" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Country *</label>
                <select {...businessForm.register('country')} className="input">
                  {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Currency *</label>
                <select {...businessForm.register('currency')} className="input">
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="CAD">CAD</option>
                  <option value="AUD">AUD</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Timezone *</label>
                <select {...businessForm.register('timezone')} className="input">
                  {timezones.map(tz => <option key={tz} value={tz}>{tz}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Business Type</label>
                <select {...businessForm.register('businessType')} className="input">
                  <option value="FREELANCER">Freelancer</option>
                  <option value="AGENCY">Agency</option>
                  <option value="CONSULTANT">Consultant</option>
                  <option value="SMALL_BUSINESS">Small Business</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Default Reminder Tone</label>
                <select {...businessForm.register('reminderTone')} className="input">
                  <option value="FRIENDLY">Friendly</option>
                  <option value="PROFESSIONAL">Professional</option>
                  <option value="FIRM">Firm</option>
                  <option value="FINAL_NOTICE">Final Notice</option>
                </select>
              </div>
              <div>
                <label className="label">Default Payment Terms (days)</label>
                <input type="number" min="0" max="365" {...businessForm.register('defaultPaymentTerms', { valueAsNumber: true })} className="input" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Email Sender Name</label>
                <input {...businessForm.register('emailSenderName')} className="input" placeholder="Your Business Name" />
              </div>
              <div>
                <label className="label">Email Sender Address</label>
                <input type="email" {...businessForm.register('emailSenderAddress')} className="input" placeholder="billing@yourdomain.com" />
              </div>
            </div>
            <div className="flex justify-end pt-4 border-t border-navy-200">
              <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="card p-6 max-w-2xl">
          <h3 className="text-lg font-semibold text-navy-900 mb-6">Notification Preferences</h3>
          <form onSubmit={notificationForm.handleSubmit(handleNotificationSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <h4 className="font-medium text-navy-900">Email Notifications</h4>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" {...notificationForm.register('emailReminders')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                  <span className="text-navy-700">Reminder emails sent</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" {...notificationForm.register('emailPayments')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                  <span className="text-navy-700">Payment received emails</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" {...notificationForm.register('emailWeeklyDigest')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                  <span className="text-navy-700">Weekly digest</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" {...notificationForm.register('emailMarketing')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                  <span className="text-navy-700">Marketing emails</span>
                </label>
              </div>
              <div className="space-y-4">
                <h4 className="font-medium text-navy-900">In-App Notifications</h4>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" {...notificationForm.register('inAppReminders')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                  <span className="text-navy-700">Reminder notifications</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" {...notificationForm.register('inAppPayments')} className="h-4 w-4 text-blue-600 border-navy-300 rounded" />
                  <span className="text-navy-700">Payment notifications</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end pt-4 border-t border-navy-200">
              <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Save Preferences'}</button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="card p-6 max-w-2xl">
          <h3 className="text-lg font-semibold text-navy-900 mb-6">Change Password</h3>
          <form onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)} className="space-y-4">
            <div>
              <label className="label">Current Password</label>
              <input type="password" {...passwordForm.register('currentPassword', { required: 'Required' })} className="input" />
            </div>
            <div>
              <label className="label">New Password</label>
              <input type="password" {...passwordForm.register('newPassword', { required: 'Required', minLength: 8 })} className="input" />
            </div>
            <div>
              <label className="label">Confirm New Password</label>
              <input type="password" {...passwordForm.register('confirmPassword', { required: 'Required' })} className="input" />
            </div>
            <div className="flex justify-end pt-4 border-t border-navy-200">
              <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Changing...' : 'Change Password'}</button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'integrations' && (
        <div className="space-y-6">
          <div className="card p-6">
            <h3 className="text-lg font-semibold text-navy-900 mb-4">Email (Resend)</h3>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Resend</p>
                <p className="text-sm text-navy-500">Transactional email service</p>
              </div>
              <span className="badge badge-success">Connected</span>
            </div>
            <div className="mt-4 flex gap-3">
              <input type="email" placeholder="your@email.com" className="input flex-1" />
              <button onClick={handleTestEmail} disabled={loading} className="btn-secondary">{loading ? 'Sending...' : 'Send Test Email'}</button>
            </div>
          </div>
          <div className="card p-6">
            <h3 className="text-lg font-semibold text-navy-900 mb-4">AI (OpenAI)</h3>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">OpenAI</p>
                <p className="text-sm text-navy-500">AI-powered reminders & replies</p>
              </div>
              <span className="badge badge-violet">Configured</span>
            </div>
          </div>
          <div className="card p-6">
            <h3 className="text-lg font-semibold text-navy-900 mb-4">Payments (Stripe)</h3>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Stripe</p>
                <p className="text-sm text-navy-500">Online payment processing</p>
              </div>
              <span className="badge badge-success">Connected</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}