'use client'

import { useCallback, useEffect, useState } from 'react'
import { Gift, HelpCircle, Play, ShieldCheck, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'

interface QuestionDoc {
  id: string
  authorName: string
  question: string
  answer?: string
  status: 'pending' | 'published' | 'rejected'
  product?: { title?: string } | string
}

interface GiftCardDoc {
  id: string
  code: string
  initialBalance: number
  currentBalance: number
  recipientEmail?: string
  isActive?: boolean
}

export function SettingsExtensions() {
  const [runningJob, setRunningJob] = useState<string | null>(null)
  const [devCounts, setDevCounts] = useState<{ email: number; wa: number } | null>(null)
  const [integrations, setIntegrations] = useState<{
    razorpayConfigured: boolean
    resendConfigured: boolean
    whatsappConfigured: boolean
    cronSecretConfigured: boolean
    shiprocketConfigured: boolean
    metaCapiConfigured: boolean
    cloudinaryConfigured?: boolean
    vercelBlobConfigured?: boolean
  } | null>(null)

  const [questions, setQuestions] = useState<QuestionDoc[]>([])
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({})

  const [giftCards, setGiftCards] = useState<GiftCardDoc[]>([])
  const [newGcBalance, setNewGcBalance] = useState('1000')
  const [newGcEmail, setNewGcEmail] = useState('')
  const [creatingGc, setCreatingGc] = useState(false)

  const [totpEnabled, setTotpEnabled] = useState(false)
  const [totpSecret, setTotpSecret] = useState('')
  const [totpUri, setTotpUri] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [savingTotp, setSavingTotp] = useState(false)

  const loadAll = useCallback(async () => {
    const [mRes, qRes, gRes, tRes] = await Promise.all([
      fetch('/api/admin/maintenance', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/admin/questions', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/admin/gift-cards', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/admin/security/2fa', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
    ])

    if (mRes?.success) {
      setDevCounts({
        email: Number(mRes.data.devEmailCount ?? 0),
        wa: Number(mRes.data.devWhatsAppCount ?? 0),
      })
      if (mRes.data.integrations) {
        setIntegrations(mRes.data.integrations)
      }
    }
    if (qRes?.success && Array.isArray(qRes.data?.questions)) {
      setQuestions(qRes.data.questions)
    }
    if (gRes?.success && Array.isArray(gRes.data?.giftCards)) {
      setGiftCards(gRes.data.giftCards)
    }
    if (tRes?.success) {
      setTotpEnabled(Boolean(tRes.data.enabled))
      setTotpSecret(String(tRes.data.secret ?? ''))
      setTotpUri(String(tRes.data.otpauthUri ?? ''))
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const triggerJob = async (job: 'release_reservations' | 'abandoned_carts' | 'review_requests') => {
    setRunningJob(job)
    try {
      const res = await fetch('/api/admin/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Job failed.')
        return
      }
      toast.success(`Job "${job}" completed: ${JSON.stringify(json.data)}`)
      void loadAll()
    } finally {
      setRunningJob(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Automation & Lifecycle Jobs */}
      <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <div>
            <h2 className="font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
              Lifecycle Automation &amp; Messaging
            </h2>
            <p className="mt-0.5 text-muted">
              Trigger scheduled cron jobs manually or configure Vercel/System Cron against `/api/cron/*`.
            </p>
          </div>
          {devCounts && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-[11px] text-ink">
              <Smartphone className="h-3.5 w-3.5 text-bronze" />
              Dev Previews: {devCounts.email} Emails · {devCounts.wa} WhatsApps
            </span>
          )}
        </div>
        {integrations && (
          <div className="mt-3 flex flex-wrap gap-2 border-b border-hairline pb-3">
            {[
              { label: 'Razorpay', live: integrations.razorpayConfigured },
              { label: 'Resend Email', live: integrations.resendConfigured },
              { label: 'WhatsApp API', live: integrations.whatsappConfigured },
              { label: 'CRON_SECRET', live: integrations.cronSecretConfigured },
              { label: 'Shiprocket', live: integrations.shiprocketConfigured },
              { label: 'Meta CAPI', live: integrations.metaCapiConfigured },
              {
                label: 'Cloud Media',
                live: Boolean(
                  integrations.cloudinaryConfigured || integrations.vercelBlobConfigured,
                ),
              },
            ].map((item) => (
              <span
                key={item.label}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] ${
                  item.live
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    item.live ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                />
                {item.label}: {item.live ? 'Live' : 'Log-Only Fallback'}
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2.5">
          {[
            { id: 'release_reservations' as const, label: 'Release Expired Reservations' },
            { id: 'abandoned_carts' as const, label: 'Send Abandoned Cart Recovery' },
            { id: 'review_requests' as const, label: 'Send 7-Day Review Invites' },
          ].map((j) => (
            <button
              key={j.id}
              type="button"
              disabled={runningJob !== null}
              onClick={() => void triggerJob(j.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-4 py-2 font-medium text-ink transition hover:border-ink disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 text-bronze" />
              {runningJob === j.id ? 'Running…' : j.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Q&A Moderation */}
      <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <HelpCircle className="h-4 w-4 text-bronze" />
          <h2 className="font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
            Product Q&amp;A Queue ({questions.length})
          </h2>
        </div>
        {questions.length === 0 ? (
          <p className="mt-4 text-muted">No customer questions yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {questions.slice(0, 8).map((q) => {
              const prodTitle =
                typeof q.product === 'object' && q.product ? q.product.title : 'Product'
              return (
                <div key={q.id} className="rounded-xl border border-hairline bg-canvas p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">
                      {prodTitle} · {q.authorName}
                    </span>
                    <span className="rounded-full bg-stone-soft px-2 py-0.5 font-mono text-[10px] uppercase">
                      {q.status}
                    </span>
                  </div>
                  <p className="mt-1 text-ink">Q: {q.question}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input
                      value={answerDrafts[q.id] ?? q.answer ?? ''}
                      onChange={(e) =>
                        setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Write official studio answer..."
                      className="h-8 flex-1 rounded-lg border border-hairline bg-surface px-3 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ans = (answerDrafts[q.id] ?? q.answer ?? '').trim()
                        if (!ans) return
                        const res = await fetch('/api/admin/questions', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: q.id, answer: ans, status: 'published' }),
                        })
                        if (res.ok) {
                          toast.success('Answer published on PDP')
                          void loadAll()
                        }
                      }}
                      className="rounded-lg bg-ink px-3 py-1.5 font-medium text-canvas hover:opacity-90"
                    >
                      Publish Answer
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Gift Cards Manager */}
      <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <Gift className="h-4 w-4 text-bronze" />
          <h2 className="font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
            Digital Gift Cards ({giftCards.length})
          </h2>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setCreatingGc(true)
            try {
              const res = await fetch('/api/admin/gift-cards', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  initialBalance: Number(newGcBalance) || 1000,
                  recipientEmail: newGcEmail.trim() || undefined,
                }),
              })
              const json = await res.json()
              if (!res.ok || !json.success) {
                toast.error(json?.error?.message || 'Unable to issue gift card.')
                return
              }
              toast.success(`Issued gift card ${json.data.giftCard.code}`)
              setNewGcEmail('')
              void loadAll()
            } finally {
              setCreatingGc(false)
            }
          }}
          className="mt-4 flex flex-wrap gap-2"
        >
          <input
            type="number"
            min={100}
            value={newGcBalance}
            onChange={(e) => setNewGcBalance(e.target.value)}
            placeholder="Balance ₹"
            className="h-9 w-32 rounded-lg border border-hairline bg-canvas px-3 font-mono text-xs text-ink"
          />
          <input
            type="email"
            value={newGcEmail}
            onChange={(e) => setNewGcEmail(e.target.value)}
            placeholder="Recipient email (optional)"
            className="h-9 flex-1 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
          />
          <button
            type="submit"
            disabled={creatingGc}
            className="rounded-lg bg-ink px-4 font-medium text-canvas hover:opacity-90 disabled:opacity-50"
          >
            {creatingGc ? 'Issuing…' : 'Issue Gift Card'}
          </button>
        </form>
        {giftCards.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {giftCards.slice(0, 6).map((gc) => (
              <div
                key={gc.id}
                className="flex items-center justify-between rounded-xl border border-hairline bg-canvas px-3.5 py-2.5"
              >
                <span className="font-mono font-semibold text-ink">{gc.code}</span>
                <span className="font-mono text-muted">
                  {formatINR(gc.currentBalance)} / {formatINR(gc.initialBalance)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Staff TOTP 2FA */}
      <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <ShieldCheck className="h-4 w-4 text-bronze" />
          <h2 className="font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
            Admin Account Security (RFC 6238 TOTP 2FA)
          </h2>
        </div>
        {totpEnabled ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium text-sage">
              Two-factor authentication is active on your staff account.
            </span>
            <button
              type="button"
              disabled={savingTotp}
              onClick={async () => {
                setSavingTotp(true)
                try {
                  await fetch('/api/admin/security/2fa', { method: 'DELETE' })
                  toast.success('2FA disabled')
                  void loadAll()
                } finally {
                  setSavingTotp(false)
                }
              }}
              className="rounded-lg border border-red-300 px-3.5 py-1.5 text-red-600 hover:bg-red-50"
            >
              Disable 2FA
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="text-muted">
              Add secret <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-ink">{totpSecret}</code>{' '}
              in Google Authenticator / 1Password, then verify a 6-digit code:
            </p>
            {totpUri && (
              <p className="truncate font-mono text-[10px] text-muted" title={totpUri}>
                {totpUri}
              </p>
            )}
            <div className="flex gap-2">
              <input
                maxLength={6}
                inputMode="numeric"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="6-digit TOTP code"
                className="h-9 w-40 rounded-lg border border-hairline bg-canvas px-3 font-mono text-xs text-ink"
              />
              <button
                type="button"
                disabled={savingTotp || totpCode.length !== 6}
                onClick={async () => {
                  setSavingTotp(true)
                  try {
                    const res = await fetch('/api/admin/security/2fa', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ secret: totpSecret, code: totpCode }),
                    })
                    const json = await res.json()
                    if (!res.ok || !json.success) {
                      toast.error(json?.error?.message || 'Verification failed.')
                      return
                    }
                    toast.success(json.data.message)
                    setTotpCode('')
                    void loadAll()
                  } finally {
                    setSavingTotp(false)
                  }
                }}
                className="rounded-lg bg-ink px-4 font-medium text-canvas hover:opacity-90 disabled:opacity-50"
              >
                Enable 2FA
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
