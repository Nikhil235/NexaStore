'use client'

import { useEffect, useState } from 'react'
import { Copy, Gift, Share2, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'

export default function AccountRewardsPage() {
  const [rewards, setRewards] = useState<{
    storeCreditBalance: number
    referralCode: string
    referredFriendsCount: number
    referralBonusAmount: number
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [gcCode, setGcCode] = useState('')
  const [gcResult, setGcResult] = useState<{
    code: string
    currentBalance: number
    expiresAt: string | null
  } | null>(null)
  const [checkingGc, setCheckingGc] = useState(false)

  useEffect(() => {
    fetch('/api/account/rewards', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.success) setRewards(j.data)
      })
      .finally(() => setLoading(false))
  }, [])

  const handleCheckGiftCard = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!gcCode.trim()) return
    setCheckingGc(true)
    setGcResult(null)
    try {
      const res = await fetch('/api/gift-cards/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: gcCode.trim() }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Gift card invalid or inactive.')
        return
      }
      setGcResult(json.data)
    } finally {
      setCheckingGc(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-hairline bg-surface p-6">
        <p className="font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
          NexaStore Wallet
        </p>
        <h1 className="mt-1 font-display text-3xl text-ink">Store Credit &amp; Gift Cards</h1>
        {loading ? (
          <p className="mt-4 text-xs text-muted">Loading wallet…</p>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-hairline bg-canvas p-5">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Wallet className="h-4 w-4 text-bronze" />
                Available Store Credit
              </div>
              <p className="mt-2 font-mono text-3xl font-semibold text-ink">
                {formatINR(rewards?.storeCreditBalance ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                Redeemable automatically at checkout. Instant credit refunds settle here in seconds.
              </p>
            </div>

            <div className="rounded-2xl border border-hairline bg-canvas p-5">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Share2 className="h-4 w-4 text-bronze" />
                Referral Credit
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {rewards?.referralCode ? (
                  <>
                    <code className="rounded-lg border border-hairline bg-surface px-3 py-1.5 font-mono text-sm font-semibold text-ink">
                      {rewards.referralCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(rewards.referralCode)
                        toast.success('Referral code copied!')
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-xs text-ink hover:border-ink"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-muted">Referral code generated after your first delivered order.</span>
                )}
              </div>
              <p className="mt-2 text-[11px] text-muted">
                Eligible friends get ₹500 off their first qualifying order; you earn ₹500 store credit once delivered. Friends referred: <strong className="text-ink">{rewards?.referredFriendsCount ?? 0}</strong>
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-bronze" />
          <h2 className="font-display text-2xl text-ink">Check Gift Card Balance</h2>
        </div>
        <form onSubmit={handleCheckGiftCard} className="mt-4 flex flex-wrap gap-2">
          <input
            value={gcCode}
            onChange={(e) => setGcCode(e.target.value.toUpperCase())}
            placeholder="e.g. NEXAGIFT500"
            className="h-10 min-w-0 flex-1 rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-base text-ink uppercase focus:border-ink focus:outline-none sm:text-xs"
          />
          <button
            type="submit"
            disabled={checkingGc}
            className="h-10 w-full rounded-xl bg-ink px-5 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50 sm:w-auto"
          >
            {checkingGc ? 'Checking…' : 'Check Balance'}
          </button>
        </form>
        {gcResult && (
          <div className="mt-4 rounded-xl border border-sage/40 bg-sage/10 p-4 text-xs">
            <p className="font-mono font-semibold text-ink">
              {gcResult.code} — Balance: {formatINR(gcResult.currentBalance)}
            </p>
            {gcResult.expiresAt && (
              <p className="mt-1 text-muted">
                Valid until {new Date(gcResult.expiresAt).toLocaleDateString('en-IN')}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
