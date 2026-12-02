'use client'

import { useState } from 'react'
import { Download, ShieldAlert, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { clearAnalyticsConsentChoice } from '@/lib/commerce/analytics-client'

export default function AccountPrivacyPage() {
  const [requestingDelete, setRequestingDelete] = useState(false)
  const [deletionMsg, setDeletionMsg] = useState<string | null>(null)

  const handleRequestDeletion = async () => {
    setRequestingDelete(true)
    try {
      const res = await fetch('/api/account/privacy', { method: 'POST' })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to log erasure request.')
        return
      }
      setDeletionMsg(json.data.message)
      toast.success('DPDP data erasure request logged.')
    } finally {
      setRequestingDelete(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-hairline bg-surface p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-bronze" />
          <p className="font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
            Digital Personal Data Protection Act (India)
          </p>
        </div>
        <h1 className="mt-1 font-display text-3xl text-ink">Privacy &amp; Data Controls</h1>
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">
          Download a portable JSON archive of your NexaStore profile, saved Indian addresses, order
          history, and product reviews, or reset your analytics consent preferences anytime.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href="/api/account/privacy"
            className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-canvas transition hover:opacity-90"
          >
            <Download className="h-3.5 w-3.5" />
            Download My Data (JSON)
          </a>
          <button
            type="button"
            onClick={() => {
              clearAnalyticsConsentChoice()
              toast.success('Privacy banner reset. Refresh page to choose consent again.')
            }}
            className="rounded-full border border-hairline bg-canvas px-5 py-2.5 text-xs font-medium text-ink transition hover:border-ink"
          >
            Reset Cookie Preferences
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-red-200 bg-surface p-6 dark:border-red-900/40">
        <div className="flex items-center gap-2 text-red-600">
          <ShieldAlert className="h-4 w-4" />
          <h2 className="font-display text-2xl text-ink">Request Account &amp; Data Deletion</h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Submitting an erasure request flags your profile for removal within 72 hours. Statutory GST
          tax invoices remain retained strictly as required under Indian GST accounting rules.
        </p>
        {deletionMsg ? (
          <p className="mt-4 rounded-xl border border-amber-400/50 bg-amber-50/70 p-3 text-xs text-ink dark:bg-amber-950/30">
            {deletionMsg}
          </p>
        ) : (
          <button
            type="button"
            disabled={requestingDelete}
            onClick={() => void handleRequestDeletion()}
            className="mt-4 rounded-full border border-red-300 bg-red-50 px-5 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
          >
            {requestingDelete ? 'Submitting…' : 'Submit DPDP Deletion Request'}
          </button>
        )}
      </div>
    </div>
  )
}
