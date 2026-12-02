'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { GstInvoiceView, type InvoiceOrderShape } from '@/components/storefront/gst-invoice-view'

export default function AccountOrderDetailPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>
}) {
  const { orderNumber } = use(params)
  const [order, setOrder] = useState<
    (InvoiceOrderShape & {
      returnRequest?: {
        status?: string
        resolutionType?: string
        reason?: string
        resolutionNote?: string
        requestedItems?: Array<{ sku: string; title: string; quantity: number }>
      }
      shipment?: {
        carrier?: string
        trackingNumber?: string
        trackingUrl?: string
        estimatedDelivery?: string
        deliveredAt?: string
      }
    }) | null
  >(null)
  const [storeSettings, setStoreSettings] = useState<{
    storeName: string
    storeGstin: string
    warehouseAddress: string
    warehouseCity: string
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [returnReason, setReturnReason] = useState('')
  const [resolutionType, setResolutionType] = useState<'refund' | 'exchange' | 'store_credit'>('refund')
  const [selectedSkus, setSelectedSkus] = useState<Record<string, boolean>>({})
  const [returnPhotosRaw, setReturnPhotosRaw] = useState('')
  const [submittingReturn, setSubmittingReturn] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`, { cache: 'no-store' })
      const json = await res.json()
      if (json.success) {
        setOrder(json.data.order)
        if (json.data.storeSettings) setStoreSettings(json.data.storeSettings)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber])

  const handleReturnRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmittingReturn(true)
    try {
      const requestedItems = (order?.items ?? [])
        .filter((i) => selectedSkus[i.sku])
        .map((i) => ({ sku: i.sku, title: i.titleSnapshot, quantity: i.quantity }))
      const photoUrls = returnPhotosRaw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4)
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: returnReason,
          resolutionType,
          requestedItems,
          photoUrls,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to submit request.')
        return
      }
      toast.success(
        json.data.action === 'cancelled'
          ? 'Order cancelled and stock released.'
          : `Return request submitted to ${storeSettings?.warehouseCity || 'store'} support desk.`,
      )
      setReturnReason('')
      await load()
    } finally {
      setSubmittingReturn(false)
    }
  }

  if (loading) return <p className="text-xs text-muted">Loading order details…</p>
  if (!order) return <p className="text-xs text-red-600">Order not found.</p>

  const canCancelOrReturn = !['cancelled', 'refunded', 'return_requested'].includes(order.status)
  const canRetryPayment =
    order.paymentMethod !== 'cod' &&
    ['pending_payment', 'payment_failed'].includes(order.status) &&
    order.paymentStatus !== 'paid'
  const hasSafeTrackingUrl = Boolean(
    order.shipment?.trackingUrl && /^https?:\/\//i.test(order.shipment.trackingUrl.trim()),
  )

  return (
    <div className="space-y-6">
      <Link
        href="/account/orders"
        className="no-print inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Orders
      </Link>

      {canRetryPayment && (
        <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/40 bg-amber-50/80 p-5 text-xs dark:bg-amber-950/25">
          <div>
            <p className="font-mono text-[11px] font-semibold text-amber-800 uppercase dark:text-amber-300">
              Payment Pending / Unsuccessful
            </p>
            <p className="mt-1 text-ink">
              Complete payment for order <span className="font-mono">{order.orderNumber}</span> to
              confirm dispatch. Reserved stock will be allocated automatically on retry.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/order-confirmation/${encodeURIComponent(order.orderNumber)}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2 font-medium text-canvas hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Payment
            </Link>
            <Link
              href={`/checkout?retryOrder=${encodeURIComponent(order.orderNumber)}`}
              className="rounded-full border border-hairline bg-surface px-4 py-2 font-medium text-ink hover:border-ink"
            >
              Resume in Checkout
            </Link>
          </div>
        </div>
      )}

      <GstInvoiceView
        order={order}
        storeName={storeSettings?.storeName}
        storeGstin={storeSettings?.storeGstin ?? ''}
        warehouseAddress={storeSettings?.warehouseAddress ?? ''}
      />

      {order.shipment?.trackingNumber && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface p-5 text-xs">
          <div>
            <p className="font-mono text-[10px] tracking-wider text-muted uppercase">
              Courier Tracking
            </p>
            <p className="mt-1 font-medium text-ink">
              {order.shipment.carrier} · AWB:{' '}
              <span className="font-mono">{order.shipment.trackingNumber}</span>
            </p>
            {order.shipment.estimatedDelivery && (
              <p className="mt-1 text-muted">ETA: {order.shipment.estimatedDelivery}</p>
            )}
          </div>
          {hasSafeTrackingUrl && (
            <a
              href={order.shipment.trackingUrl}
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

      {order.returnRequest?.status && order.returnRequest.status !== 'none' && (
        <div className="no-print rounded-2xl border border-bronze/40 bg-bronze/10 p-5 text-xs">
          <p className="font-semibold text-ink uppercase">
            Return / Cancellation Status: {order.returnRequest.status}
          </p>
          {order.returnRequest.reason && (
            <p className="mt-1 text-muted">Reason: {order.returnRequest.reason}</p>
          )}
          {order.returnRequest.resolutionNote && (
            <p className="mt-1 text-ink">Resolution: {order.returnRequest.resolutionNote}</p>
          )}
        </div>
      )}

      {canCancelOrReturn && (
        <form
          onSubmit={handleReturnRequest}
          className="no-print space-y-4 rounded-2xl border border-hairline bg-surface p-6 text-xs"
        >
          <h3 className="flex items-center gap-2 font-display text-2xl text-ink">
            <RotateCcw className="h-4 w-4 text-bronze" />
            Request Cancellation, Return or Instant Exchange
          </h3>

          {(order.items ?? []).length > 0 && (
            <div>
              <p className="font-medium text-ink">Select Items (leave unchecked for full order)</p>
              <div className="mt-2 space-y-1.5">
                {(order.items ?? []).map((item) => (
                  <label
                    key={item.sku}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-hairline bg-canvas px-3 py-2"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedSkus[item.sku])}
                        onChange={(e) =>
                          setSelectedSkus((prev) => ({ ...prev, [item.sku]: e.target.checked }))
                        }
                      />
                      <span className="font-medium text-ink">{item.titleSnapshot}</span>
                      <span className="text-muted">({item.variantTitleSnapshot})</span>
                    </span>
                    <span className="font-mono text-muted">×{item.quantity}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {order.status === 'delivered' && (
            <div>
              <p className="font-medium text-ink">Preferred Resolution</p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                  { id: 'exchange' as const, label: 'Instant Replacement Exchange' },
                  { id: 'store_credit' as const, label: 'Instant Store Credit (Fastest)' },
                  { id: 'refund' as const, label: 'Original Payment Refund' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setResolutionType(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-left font-medium transition ${
                      resolutionType === opt.id
                        ? 'border-ink bg-ink text-canvas'
                        : 'border-hairline bg-canvas text-ink hover:border-ink/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <textarea
            required
            minLength={8}
            rows={3}
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            placeholder="Describe why you would like to cancel, exchange, or return..."
            className="w-full rounded-xl border border-hairline bg-canvas p-3.5 text-xs text-ink"
          />

          <input
            value={returnPhotosRaw}
            onChange={(e) => setReturnPhotosRaw(e.target.value)}
            placeholder="Optional photo URLs for damaged/defective item (https://..., comma-separated)"
            className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-xs text-ink"
          />

          <button
            type="submit"
            disabled={submittingReturn}
            className="rounded-full border border-ink px-5 py-2 text-xs font-medium text-ink hover:bg-ink hover:text-canvas"
          >
            {submittingReturn ? 'Submitting…' : 'Submit Request'}
          </button>
        </form>
      )}
    </div>
  )
}
