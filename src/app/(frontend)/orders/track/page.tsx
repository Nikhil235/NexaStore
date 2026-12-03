'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Package,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'

interface TrackedOrder {
  orderNumber: string
  invoiceNumber: string
  status: string
  paymentStatus: string
  fulfillmentStatus: string
  paymentMethod: string
  grandTotal: number
  placedAt: string
  shippingCity?: string
  shippingState?: string
  shippingPincode?: string
  shipment?: {
    carrier?: string
    trackingNumber?: string
    trackingUrl?: string
    estimatedDelivery?: string
    shippedAt?: string
    deliveredAt?: string
  }
  items: Array<{
    titleSnapshot: string
    variantTitleSnapshot: string
    sku: string
    quantity: number
    lineTotal: number
  }>
}

const STAGES = ['confirmed', 'processing', 'shipped', 'delivered'] as const

const SPECIAL_STATUS_META: Record<
  string,
  { label: string; description: string; tone: 'amber' | 'rose' }
> = {
  pending_payment: {
    label: 'Awaiting Payment Authorization',
    description:
      'Your order was created and is awaiting payment completion before dispatch.',
    tone: 'amber',
  },
  payment_failed: {
    label: 'Payment Incomplete',
    description:
      'The payment attempt did not go through. Reserved stock was released and you can retry payment cleanly.',
    tone: 'rose',
  },
  cancelled: {
    label: 'Order Cancelled',
    description: 'This order was cancelled and any reserved inventory has been released.',
    tone: 'rose',
  },
  return_requested: {
    label: 'Return Requested',
    description:
      'Your return request is under review by our support desk. Check your email or account for updates.',
    tone: 'amber',
  },
  refunded: {
    label: 'Order Refunded',
    description:
      'Refund processing has been completed. Settlement to your bank or card typically takes 5–7 business days.',
    tone: 'amber',
  },
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false
  return /^https?:\/\//i.test(url.trim())
}

function OrderTrackContent() {
  const searchParams = useSearchParams()
  const prefillOrderNumber = searchParams.get('orderNumber') || ''

  const [orderNumber, setOrderNumber] = useState('')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [tracked, setTracked] = useState<TrackedOrder | null>(null)

  useEffect(() => {
    if (prefillOrderNumber.trim()) {
      setOrderNumber(prefillOrderNumber.trim().toUpperCase())
    }
  }, [prefillOrderNumber])

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setLookupError(null)
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, email }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        const msg =
          json?.error?.message || 'No matching order found for that order number and email.'
        toast.error(msg)
        setLookupError(msg)
        setTracked(null)
        return
      }
      setTracked(json.data.order)
    } finally {
      setLoading(false)
    }
  }

  const stageIndex = tracked
    ? STAGES.indexOf(tracked.status as (typeof STAGES)[number])
    : -1
  const isFulfillmentPipeline = stageIndex !== -1
  const specialMeta = tracked ? SPECIAL_STATUS_META[tracked.status] : undefined
  const canRetryOnlinePayment = Boolean(
    tracked &&
      tracked.paymentMethod !== 'cod' &&
      (tracked.status === 'pending_payment' || tracked.status === 'payment_failed') &&
      tracked.paymentStatus !== 'paid',
  )

  return (
    <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-14 lg:px-8">
      <div className="text-center">
        <p className="font-mono text-[11px] tracking-[0.12em] text-bronze uppercase">
          Order Status
        </p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-5xl">Track Your Order</h1>
        <p className="mt-2 text-xs text-muted">
          Enter the order number from your confirmation receipt (e.g.{' '}
          <span className="font-mono text-ink">NX-YYYY-XXXXXX</span>) and checkout email address to
          view live shipment updates. Need help? Email{' '}
          <span className="font-mono text-ink">concierge@nexastore.in</span>.
        </p>
      </div>

      <form
        onSubmit={handleTrack}
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-hairline bg-surface p-4 sm:mt-8 sm:grid-cols-12 sm:p-6"
      >
        <input
          required
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
          placeholder="Order Number (NX-YYYY-...)"
          aria-label="Order Number"
          className="h-11 rounded-xl border border-hairline bg-canvas px-4 font-mono text-base text-ink uppercase focus:border-ink focus:outline-none sm:col-span-5 sm:text-sm"
        />
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Checkout Email Address"
          aria-label="Checkout Email Address"
          className="h-11 rounded-xl border border-hairline bg-canvas px-4 text-base text-ink focus:border-ink focus:outline-none sm:col-span-5 sm:text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas sm:col-span-2"
        >
          <Search className="h-3.5 w-3.5" />
          {loading ? '…' : 'Track'}
        </button>
      </form>

      {lookupError && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300"
        >
          {lookupError}
        </div>
      )}

      {tracked && (
        <div className="mt-8 space-y-6 rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
            <div>
              <p className="font-mono text-xs text-muted">{tracked.invoiceNumber}</p>
              <h2 className="mt-0.5 font-display text-3xl text-ink">{tracked.orderNumber}</h2>
              <p className="mt-1 text-xs text-muted">
                Destination: {tracked.shippingCity}, {tracked.shippingState} —{' '}
                {tracked.shippingPincode}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <span className="inline-flex rounded-full bg-bronze/15 px-3 py-1 font-mono text-xs font-semibold text-bronze uppercase">
                {tracked.status.replace(/_/g, ' ')}
              </span>
              <p className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-ink">
                {formatINR(tracked.grandTotal)} ({tracked.paymentMethod.toUpperCase()})
              </p>
            </div>
          </div>

          {isFulfillmentPipeline ? (
            <div className="grid grid-cols-4 gap-1 sm:gap-2">
              {STAGES.map((stage, idx) => {
                const reached = idx <= stageIndex
                return (
                  <div key={stage} className="min-w-0 text-center">
                    <div
                      className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full border ${
                        reached
                          ? 'border-sage bg-sage text-white'
                          : 'border-hairline bg-stone-soft text-muted'
                      }`}
                    >
                      {stage === 'shipped' ? (
                        <Truck className="h-4 w-4" />
                      ) : stage === 'delivered' ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <Package className="h-4 w-4" />
                      )}
                    </div>
                    <p className="mt-2 truncate font-mono text-[9px] uppercase text-ink sm:text-[10px]">
                      {stage}
                    </p>
                  </div>
                )
              })}
            </div>
          ) : (
            <div
              className={`rounded-2xl border p-4 text-xs ${
                specialMeta?.tone === 'rose'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      {specialMeta?.label || tracked.status.replace(/_/g, ' ')}
                    </p>
                    {specialMeta?.description && (
                      <p className="mt-1 opacity-90">{specialMeta.description}</p>
                    )}
                  </div>
                </div>
                {canRetryOnlinePayment && (
                  <Link
                    href={`/checkout?retryOrder=${encodeURIComponent(tracked.orderNumber)}&email=${encodeURIComponent(email)}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas hover:opacity-90"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Payment
                  </Link>
                )}
              </div>
            </div>
          )}

          {tracked.shipment?.trackingNumber && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-stone-soft/70 p-4 text-xs">
              <div>
                <p className="font-medium text-ink">
                  Courier: {tracked.shipment.carrier} · AWB:{' '}
                  <span className="font-mono">{tracked.shipment.trackingNumber}</span>
                </p>
                {tracked.shipment.estimatedDelivery && (
                  <p className="mt-1 text-muted">
                    Status / ETA: {tracked.shipment.estimatedDelivery}
                  </p>
                )}
              </div>
              {isSafeHttpUrl(tracked.shipment.trackingUrl) && (
                <a
                  href={tracked.shipment.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-4 py-2 font-medium text-ink transition hover:border-ink"
                >
                  Track on Carrier
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          <ul className="divide-y divide-hairline border-t border-hairline pt-2 text-xs">
            {tracked.items.map((item, idx) => (
              <li key={idx} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium text-ink">{item.titleSnapshot}</p>
                  <p className="text-muted">
                    {item.variantTitleSnapshot} × {item.quantity}
                  </p>
                </div>
                <span className="font-mono font-medium tabular-nums text-ink">
                  {formatINR(item.lineTotal)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export default function OrderTrackPage() {
  return (
    <Suspense
      fallback={
        <section className="mx-auto max-w-3xl px-4 py-14 text-center text-xs text-muted">
          Loading order tracker…
        </section>
      }
    >
      <OrderTrackContent />
    </Suspense>
  )
}
