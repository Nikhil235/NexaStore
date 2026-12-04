'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useStorefront } from '@/components/providers/storefront-provider'

export default function AccountProfilePage() {
  const { user, refreshAuth } = useStorefront()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [gstin, setGstin] = useState('')
  const [saving, setSaving] = useState(false)
  const [sendingVerify, setSendingVerify] = useState(false)
  const [verifySent, setVerifySent] = useState(false)

  useEffect(() => {
    if (!user) return
    setName(user.name)
    setPhone(user.phone)
    setGstin(user.gstin)
  }, [user])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, gstin }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to update profile.')
        return
      }
      await refreshAuth()
      toast.success('Profile updated')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
      <h1 className="font-display text-3xl text-ink">Profile & B2B GST Settings</h1>
      <p className="mt-1 text-xs text-muted">
        Save your contact details and optional 15-character GSTIN for one-click checkout invoicing.
      </p>

      <form onSubmit={handleSave} className="mt-6 max-w-lg space-y-4">
        <div>
          <label htmlFor="account-full-name" className="block text-xs font-medium text-ink">Full Name</label>
          <input
            id="account-full-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-base text-ink sm:text-sm"
          />
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="account-email" className="block text-xs font-medium text-ink">Email Address</label>
            {user?.emailVerified ? (
              <span className="inline-flex items-center rounded-full bg-sage/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-sage uppercase">
                Verified
              </span>
            ) : (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 uppercase dark:text-amber-300">
                  Unverified
                </span>
                <button
                  type="button"
                  disabled={sendingVerify || verifySent}
                  onClick={async () => {
                    setSendingVerify(true)
                    try {
                      const res = await fetch('/api/auth/verify-email', { method: 'POST' })
                      const json = await res.json()
                      if (!res.ok || !json.success) {
                        toast.error(json?.error?.message || 'Unable to send verification link.')
                        return
                      }
                      setVerifySent(true)
                      toast.success('Verification email sent. Check your inbox.')
                    } finally {
                      setSendingVerify(false)
                    }
                  }}
                  className="text-[11px] font-medium text-bronze underline hover:text-ink disabled:opacity-50"
                >
                  {sendingVerify
                    ? 'Sending…'
                    : verifySent
                      ? 'Verification Sent'
                      : 'Send Verification Email'}
                </button>
              </div>
            )}
          </div>
          <input
            id="account-email"
            disabled
            value={user?.email ?? ''}
            className="mt-1.5 w-full rounded-xl border border-hairline bg-stone-soft px-4 py-2.5 font-mono text-base text-muted sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor="account-phone" className="block text-xs font-medium text-ink">Indian Mobile (+91)</label>
          <input
            id="account-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-base text-ink sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor="account-gstin" className="block text-xs font-medium text-ink">Business GSTIN (Optional)</label>
          <input
            id="account-gstin"
            maxLength={15}
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            placeholder="29ABCDE1234F1Z5"
            className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-base text-ink uppercase sm:text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-ink px-6 py-2.5 text-xs font-medium text-canvas"
        >
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </form>
    </div>
  )
}
