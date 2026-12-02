'use client'

import { useEffect, useState } from 'react'
import { Printer, Receipt, RotateCcw, Truck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'
import { SlideOver } from '@/components/dashboard/ui/slide-over'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { ConfirmDialog } from '@/components/dashboard/ui/confirm-dialog'
import { ErrorBanner } from '@/components/dashboard/ui/empty-state'
import { GstInvoiceView, type InvoiceOrderShape } from '@/components/storefront/gst-invoice-view'

interface OrderDetailData {
  order: Record<string, unknown> & InvoiceOrderShape & {
    id: string
    fulfillmentStatus?: string
    shipment?: {
      carrier?: string
      trackingNumber?: string
      trackingUrl?: string
      estimatedDelivery?: string
      shippedAt?: string
      deliveredAt?: string
    }
    returnRequest?: {
      status?: string
      resolutionType?: string
      reason?: string
      resolutionNote?: string
      requestedItems?: Array<{ sku: string; title: string; quantity: number }>
      photoUrls?: Array<{ url: string }>
    }
    attribution?: {
      utmSource?: string
      utmMedium?: string
      utmCampaign?: string
    }
    codOtpVerified?: boolean
    creditNoteNumber?: string | null
  }
  payments: Array<Record<string, unknown>>
  reservations: Array<Record<string, unknown>>
  storeSettings: {
    storeName: string
    storeGstin: string
    warehouseAddress: string
  }
}

const ORDER_STATUS_OPTIONS = [
  'pending_payment',
  'payment_failed',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'return_requested',
]

const FULFILLMENT_OPTIONS = [
  'unfulfilled',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'returned',
]

const CARRIER_OPTIONS = ['Delhivery', 'BlueDart', 'Shiprocket', 'Manual']

const RETURN_STATUS_OPTIONS = ['none', 'requested', 'approved', 'rejected', 'completed']

export function OrderDetailDrawer({
  orderId,
  canFulfill,
  canRefund,
  onClose,
  onUpdated,
}: {
  orderId: string | null
  canFulfill: boolean
  canRefund: boolean
  onClose: () => void
  onUpdated: () => void
}) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<OrderDetailData | null>(null)
  const [tab, setTab] = useState<'details' | 'invoice'>('details')

  const [status, setStatus] = useState('')
  const [fulfillmentStatus, setFulfillmentStatus] = useState('')
  const [carrier, setCarrier] = useState('Delhivery')
  const [trackingNumber, setTrackingNumber] = useState('')
  const [trackingUrl, setTrackingUrl] = useState('')
  const [estimatedDelivery, setEstimatedDelivery] = useState('')
  const [returnStatus, setReturnStatus] = useState('none')
  const [returnResolutionNote, setReturnResolutionNote] = useState('')

  const [confirmMode, setConfirmMode] = useState<'cancel' | 'refund' | null>(null)
  const [refundAmount, setRefundAmount] = useState('')
  const [refundDestination, setRefundDestination] = useState<'original' | 'store_credit'>('original')
  const [restoreStock, setRestoreStock] = useState(true)
  const [resolutionNote, setResolutionNote] = useState('')
  const [dispatching, setDispatching] = useState(false)

  const loadOrder = async (id: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/orders/${id}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error?.message || 'Unable to load order details.')
      }
      const d = json.data as OrderDetailData
      setDetail(d)
      setStatus(String(d.order.status ?? 'confirmed'))
      setFulfillmentStatus(String(d.order.fulfillmentStatus ?? 'unfulfilled'))
      setCarrier(String(d.order.shipment?.carrier ?? 'Delhivery'))
      setTrackingNumber(String(d.order.shipment?.trackingNumber ?? ''))
      setTrackingUrl(String(d.order.shipment?.trackingUrl ?? ''))
      setEstimatedDelivery(String(d.order.shipment?.estimatedDelivery ?? ''))
      setReturnStatus(String(d.order.returnRequest?.status ?? 'none'))
      setReturnResolutionNote(String(d.order.returnRequest?.resolutionNote ?? ''))
      setRefundAmount(String(d.order.grandTotal ?? 0))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!orderId) {
      setDetail(null)
      setTab('details')
      return
    }
    void loadOrder(orderId)
  }, [orderId])

  const handleSaveFulfillment = async () => {
    if (!orderId) return
    setSaving(true)
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          status,
          fulfillmentStatus,
          carrier,
          trackingNumber,
          trackingUrl,
          estimatedDelivery,
          ...(status === 'return_requested' ||
          (detail?.order.returnRequest?.status &&
            detail.order.returnRequest.status !== 'none') ||
          returnStatus !== 'none'
            ? {
                returnStatus,
                resolutionNote: returnResolutionNote || undefined,
              }
            : {}),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to update order.')
      }
      toast.success('Order fulfillment updated')
      await loadOrder(orderId)
      onUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update order.')
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmCritical = async () => {
    if (!orderId || !confirmMode) return
    setSaving(true)
    try {
      const payloadBody =
        confirmMode === 'cancel'
          ? { action: 'cancel' }
          : {
              action: 'refund',
              refundAmount: Number(refundAmount) || undefined,
              refundDestination,
              restoreStock,
              resolutionNote: resolutionNote || undefined,
            }

      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || `Failed to ${confirmMode} order.`)
      }
      toast.success(
        confirmMode === 'cancel' ? 'Order cancelled & stock released' : 'Refund recorded',
      )
      setConfirmMode(null)
      await loadOrder(orderId)
      onUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Operation failed.')
    } finally {
      setSaving(false)
    }
  }

  const order = detail?.order
  const isTerminal = order ? ['cancelled', 'refunded'].includes(String(order.status)) : false

  return (
    <>
      <SlideOver
        open={Boolean(orderId)}
        onClose={onClose}
        title={order ? `Order ${order.orderNumber}` : 'Order Details'}
        subtitle={
          order
            ? `Invoice ${order.invoiceNumber} · ${order.email} · ${new Date(order.placedAt).toLocaleString('en-IN')}`
            : 'Loading record...'
        }
        headerActions={
          order && (
            <div className="flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas p-1">
              <button
                type="button"
                onClick={() => setTab('details')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  tab === 'details' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                Operations
              </button>
              <button
                type="button"
                onClick={() => setTab('invoice')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  tab === 'invoice' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                GST Invoice
              </button>
            </div>
          )
        }
      >
        {loading && (
          <div className="space-y-4 animate-pulse">
            <div className="h-24 rounded-2xl bg-stone-soft" />
            <div className="h-44 rounded-2xl bg-stone-soft" />
          </div>
        )}

        {error && <ErrorBanner message={error} onRetry={() => orderId && void loadOrder(orderId)} />}

        {!loading && order && tab === 'invoice' && detail && (
          <div className="space-y-4">
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Tax Invoice
              </button>
            </div>
            <GstInvoiceView
              order={order}
              storeName={detail.storeSettings.storeName}
              storeGstin={detail.storeSettings.storeGstin}
              warehouseAddress={detail.storeSettings.warehouseAddress}
            />
          </div>
        )}

        {!loading && order && tab === 'details' && detail && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={String(order.status)} />
                <StatusBadge value={String(order.paymentStatus)} />
                <StatusBadge value={String(order.fulfillmentStatus ?? 'unfulfilled')} />
              </div>
              <p className="font-display text-2xl tabular-nums text-ink">
                {formatINR(Number(order.grandTotal ?? 0))}
              </p>
            </div>

            {order.returnRequest?.reason && (
              <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 text-xs">
                <p className="font-mono text-[10px] tracking-wider text-orange-700 uppercase dark:text-orange-300">
                  Customer Return / Cancellation Request ({order.returnRequest.status}
                  {order.returnRequest.resolutionType ? ` · ${order.returnRequest.resolutionType}` : ''})
                </p>
                <p className="mt-1 text-ink">{order.returnRequest.reason}</p>
                {order.returnRequest.requestedItems && order.returnRequest.requestedItems.length > 0 && (
                  <p className="mt-1.5 font-mono text-[11px] text-muted">
                    Items: {order.returnRequest.requestedItems.map((i) => `${i.title} (×${i.quantity})`).join(', ')}
                  </p>
                )}
              </div>
            )}

            {(order.attribution?.utmSource || order.attribution?.utmCampaign || order.codOtpVerified) && (
              <div className="flex flex-wrap gap-2 text-[11px]">
                {order.codOtpVerified && (
                  <span className="rounded-full bg-sage/10 px-3 py-1 font-mono text-sage">
                    COD OTP Verified
                  </span>
                )}
                {(order.attribution?.utmSource || order.attribution?.utmCampaign) && (
                  <span className="rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-muted">
                    Attribution: {[order.attribution.utmSource, order.attribution.utmMedium, order.attribution.utmCampaign].filter(Boolean).join(' / ')}
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-hairline bg-surface p-4 text-xs">
                <p className="font-mono text-[10px] tracking-wider text-muted uppercase">
                  Shipping Destination
                </p>
                <p className="mt-2 font-semibold text-ink">{order.shippingAddress?.fullName}</p>
                <p className="mt-1 text-muted">
                  {order.shippingAddress?.line1}
                  {order.shippingAddress?.line2 ? `, ${order.shippingAddress.line2}` : ''}
                </p>
                <p className="text-muted">
                  {order.shippingAddress?.city}, {order.shippingAddress?.state} —{' '}
                  {order.shippingAddress?.pincode}
                </p>
                <p className="mt-2 font-mono text-ink">
                  {order.phone} · {order.email}
                </p>
                {order.buyerGstin && (
                  <p className="mt-1 font-mono text-bronze">Buyer GSTIN: {order.buyerGstin}</p>
                )}
              </div>

              <div className="rounded-2xl border border-hairline bg-surface p-4 text-xs">
                <p className="font-mono text-[10px] tracking-wider text-muted uppercase">
                  Payment & GST Summary
                </p>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted">Method</span>
                    <span className="font-mono text-ink uppercase">{order.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Taxable Value</span>
                    <span className="font-mono tabular-nums text-ink">
                      {formatINR(order.taxableAmount, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">GST ({order.gstType})</span>
                    <span className="font-mono tabular-nums text-ink">
                      {formatINR(order.taxTotal, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Shipping + COD</span>
                    <span className="font-mono tabular-nums text-ink">
                      {formatINR((order.shippingTotal ?? 0) + (order.codFee ?? 0), true)}
                    </span>
                  </div>
                  {detail.payments[0] && (
                    <div className="mt-2 border-t border-hairline pt-2 font-mono text-[11px] text-muted">
                      Gateway Ref: {String(detail.payments[0].gatewayOrderId || detail.payments[0].provider)}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-hairline bg-surface p-4">
              <p className="mb-3 font-mono text-[10px] tracking-wider text-muted uppercase">
                Line Items ({order.items?.length ?? 0})
              </p>
              <div className="divide-y divide-hairline text-xs">
                {(order.items ?? []).map((item, idx) => (
                  <div key={`${item.sku}-${idx}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        {item.titleSnapshot} — {item.variantTitleSnapshot}
                      </p>
                      <p className="font-mono text-[11px] text-muted">
                        SKU: {item.sku} · HSN {item.hsnCode} · GST {item.gstRate}% · Qty {item.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 font-mono font-medium tabular-nums text-ink">
                      {formatINR(item.lineTotal, true)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {canFulfill && (
              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <p className="mb-3 font-mono text-[10px] tracking-wider text-muted uppercase">
                  Status & Shipment Dispatch
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="text-muted">Order Status</span>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      disabled={isTerminal}
                      className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink disabled:opacity-50"
                    >
                      {ORDER_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                      {isTerminal && <option value={String(order.status)}>{String(order.status)}</option>}
                    </select>
                  </label>

                  <label className="block text-xs">
                    <span className="text-muted">Fulfillment Stage</span>
                    <select
                      value={fulfillmentStatus}
                      onChange={(e) => setFulfillmentStatus(e.target.value)}
                      disabled={isTerminal}
                      className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink disabled:opacity-50"
                    >
                      {FULFILLMENT_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs">
                    <span className="text-muted">Courier Carrier</span>
                    <select
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
                    >
                      {CARRIER_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs">
                    <span className="text-muted">AWB / Tracking Number</span>
                    <input
                      type="text"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="e.g. DLVR98421004"
                      className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
                    />
                  </label>

                  <label className="block text-xs">
                    <span className="text-muted">Tracking URL</span>
                    <input
                      type="text"
                      value={trackingUrl}
                      onChange={(e) => setTrackingUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
                    />
                  </label>

                  <label className="block text-xs">
                    <span className="text-muted">Estimated Delivery</span>
                    <input
                      type="text"
                      value={estimatedDelivery}
                      onChange={(e) => setEstimatedDelivery(e.target.value)}
                      placeholder="e.g. 2–4 business days"
                      className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
                    />
                  </label>

                  {(status === 'return_requested' ||
                    (order.returnRequest?.status && order.returnRequest.status !== 'none')) && (
                    <>
                      <label className="block text-xs">
                        <span className="text-muted">Return Request Decision</span>
                        <select
                          value={returnStatus}
                          onChange={(e) => setReturnStatus(e.target.value)}
                          disabled={isTerminal}
                          className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink disabled:opacity-50"
                        >
                          {RETURN_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-xs">
                        <span className="text-muted">Return Resolution Note</span>
                        <input
                          type="text"
                          value={returnResolutionNote}
                          onChange={(e) => setReturnResolutionNote(e.target.value)}
                          placeholder="Customer-visible decision note"
                          className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
                        />
                      </label>
                    </>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  {canRefund && !isTerminal ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmMode('cancel')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Order
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmMode('refund')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 text-xs font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Issue Refund
                      </button>
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={dispatching || isTerminal}
                      onClick={async () => {
                        if (!orderId) return
                        setDispatching(true)
                        try {
                          const res = await fetch(`/api/admin/orders/${orderId}/dispatch`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              carrier,
                              trackingNumber: trackingNumber || undefined,
                              estimatedDelivery: estimatedDelivery || undefined,
                            }),
                          })
                          const json = await res.json()
                          if (!res.ok || !json.success) {
                            toast.error(json?.error?.message || 'Dispatch AWB failed.')
                            return
                          }
                          toast.success(`Dispatched AWB ${json.data.shipment.trackingNumber}`)
                          await loadOrder(orderId)
                          onUpdated()
                        } finally {
                          setDispatching(false)
                        }
                      }}
                      className="inline-flex h-9 items-center rounded-xl border border-ink bg-canvas px-3.5 text-xs font-medium text-ink hover:bg-stone-soft disabled:opacity-50"
                    >
                      {dispatching ? 'Generating AWB…' : '1-Click Generate AWB & Ship'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveFulfillment}
                      disabled={saving || isTerminal}
                      className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50"
                    >
                      {saving ? 'Saving...' : 'Save Dispatch Changes'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </SlideOver>

      <ConfirmDialog
        open={confirmMode !== null}
        title={confirmMode === 'cancel' ? `Cancel Order ${order?.orderNumber}?` : `Refund Order ${order?.orderNumber}?`}
        description={
          confirmMode === 'cancel'
            ? 'Cancelling this order will release active stock reservations or restore deducted inventory.'
            : 'Issuing a refund calls Razorpay/Stripe Refunds API (or credits Store Credit), generates a GST Credit Note, and emails the customer.'
        }
        confirmLabel={confirmMode === 'cancel' ? 'Cancel Order' : 'Process Refund'}
        variant="danger"
        loading={saving}
        onCancel={() => setConfirmMode(null)}
        onConfirm={handleConfirmCritical}
      >
        {confirmMode === 'refund' && (
          <div className="space-y-3 text-xs">
            <label className="block">
              <span className="text-muted">Refund Amount (INR)</span>
              <input
                type="number"
                min={1}
                max={Number(order?.grandTotal ?? 0)}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
              />
            </label>
            <label className="block">
              <span className="text-muted">Refund Destination</span>
              <select
                value={refundDestination}
                onChange={(e) => setRefundDestination(e.target.value as 'original' | 'store_credit')}
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
              >
                <option value="original">Original Payment Method (Razorpay / Stripe API)</option>
                <option value="store_credit">Instant Store Credit Wallet</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-ink">
              <input
                type="checkbox"
                checked={restoreStock}
                onChange={(e) => setRestoreStock(e.target.checked)}
                className="h-4 w-4 rounded border-hairline"
              />
              Restore item quantities back to sellable stock
            </label>
            <label className="block">
              <span className="text-muted">Resolution Note</span>
              <input
                type="text"
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Reason or gateway reference..."
                className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
              />
            </label>
          </div>
        )}
      </ConfirmDialog>
    </>
  )
}
