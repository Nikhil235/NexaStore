'use client'

import { Suspense, use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useStorefront } from '@/components/providers/storefront-provider'
import { openRazorpayCheckout } from '@/lib/commerce/razorpay-client'
import { GstInvoiceView, type InvoiceOrderShape } from '@/components/storefront/gst-invoice-view'

function OrderConfirmationContent({ orderNumber }: { orderNumber: string }) {
  const searchParams = useSearchParams()
  const emailParam = searchParams.get('email') || ''
  const { refreshCart } = useStorefront()

  const [order, setOrder] = useState<InvoiceOrderShape | null>(null)
  const [storeSettings, setStoreSettings] = useState<{
    storeName: string
    storeGstin: string
    warehouseAddress: string
    warehouseCity: string
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [retrying, setRetrying] = useState(false)

  const loadOrder = async () => {
    setLoading(true)
    try {
      const url = `/api/orders/${encodeURIComponent(orderNumber)}${
        emailParam ? `?email=${encodeURIComponent(emailParam)}` : ''
      }`
      const res = await fetch(url, { cache: 'no-store' })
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
    void loadOrder()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber, emailParam])

  const retryPayment = async () => {
    setRetrying(true)
    try {
      const retryEmail = emailParam || order?.email || ''
      const retryKey = `nx_rty_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
      const res = await fetch('/api/checkout/payments/retry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': retryKey,
        },
        body: JSON.stringify({
          orderNumber,
          ...(retryEmail ? { email: retryEmail } : {}),
          idempotencyKey: retryKey,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to retry payment.')
        return
      }

      const checkoutCfg = json.data?.checkout as
        | {
            provider: string
            keyId: string | null
            razorpayOrderId: string | null
            amountPaise: number
            demoEnabled: boolean
          }
        | undefined

      const publicKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || checkoutCfg?.keyId
      if (
        checkoutCfg?.provider === 'razorpay' &&
        publicKeyId &&
        checkoutCfg.razorpayOrderId
      ) {
        const opened = await openRazorpayCheckout({
          keyId: publicKeyId,
          razorpayOrderId: checkoutCfg.razorpayOrderId,
          amountPaise: checkoutCfg.amountPaise,
          orderNumber,
          prefill: {
            email: retryEmail,
            contact: order?.phone || undefined,
          },
          onSuccess: async (resp) => {
            const vRes = await fetch('/api/checkout/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderNumber, ...resp }),
            })
            const vJson = await vRes.json()
            if (!vRes.ok || !vJson.success) {
              toast.error(vJson?.error?.message || 'Razorpay verification failed.')
              return
            }
            await refreshCart()
            toast.success('Payment verified! Stock committed and order confirmed.')
            await loadOrder()
          },
          onFailure: async (reason) => {
            await fetch('/api/checkout/payments/cancel', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderNumber, email: retryEmail, mode: 'failed', reason }),
            }).catch(() => null)
            toast.error(reason)
            await loadOrder()
          },
          onDismiss: async () => {
            await fetch('/api/checkout/payments/cancel', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderNumber, email: retryEmail, mode: 'cancelled' }),
            }).catch(() => null)
            toast.info('Payment window closed.')
          },
        })
        if (!opened) {
          toast.error('Failed to load Razorpay Checkout.')
        }
        return
      }

      if (checkoutCfg?.provider === 'demo_gateway' && checkoutCfg.demoEnabled) {
        const confirmRes = await fetch('/api/checkout/payments/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber,
            ...(retryEmail ? { email: retryEmail } : {}),
            outcome: 'succeed',
          }),
        })
        const confirmJson = await confirmRes.json()
        if (!confirmRes.ok || !confirmJson.success) {
          toast.error(confirmJson?.error?.message || 'Unable to confirm demo payment.')
          return
        }
        await refreshCart()
        toast.success('Payment verified! Stock committed and order confirmed.')
        await loadOrder()
        return
      }

      toast.error('No payment gateway available for retry.')
    } finally {
      setRetrying(false)
    }
  }

  if (loading) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-16">
        <p className="text-sm text-muted">Loading order receipt…</p>
      </section>
    )
  }

  if (!order) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-display text-4xl text-ink">Order receipt unavailable</h1>
        <p className="mt-2 text-xs text-muted">
          Sign in or use our public order tracker with your order number and email.
        </p>
        <Link
          href="/orders/track"
          className="mt-6 inline-block rounded-full bg-ink px-6 py-2.5 text-xs font-medium text-canvas"
        >
          Track Order
        </Link>
      </section>
    )
  }

  const failed =
    order.paymentStatus === 'failed' ||
    order.status === 'pending_payment' ||
    order.status === 'payment_failed'

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:space-y-8 sm:px-6 sm:py-12 lg:px-8">
      <div
        className={`no-print rounded-2xl border p-5 sm:rounded-3xl sm:p-8 ${
          failed
            ? 'border-amber-400/50 bg-amber-50/70 dark:bg-amber-950/20'
            : 'border-sage/30 bg-sage/10'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {failed ? (
              <AlertTriangle className="mt-1 h-6 w-6 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-1 h-6 w-6 text-sage" />
            )}
            <div>
              <p className="font-mono text-xs tracking-wider uppercase text-muted">
                Order {order.orderNumber}
              </p>
              <h1 className="mt-1 font-display text-3xl text-ink sm:text-4xl">
                {failed
                  ? 'Payment Pending Authorization'
                  : order.paymentMethod === 'cod'
                    ? 'COD Order Confirmed'
                    : 'Order Confirmed & Paid'}
              </h1>
              <p className="mt-2 max-w-xl text-xs text-muted">
                {failed
                  ? 'Your previous payment attempt did not complete and reserved inventory was released safely. Click below to retry payment without duplicating your order.'
                  : `Your GST Tax Invoice is ready below. Our ${storeSettings?.warehouseCity || 'Bengaluru'} fulfillment team will dispatch your insured parcel with courier tracking.`}
              </p>
            </div>
          </div>
          {failed && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => void retryPayment()}
              className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-canvas"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
              Retry Payment Now
            </button>
          )}
        </div>
      </div>

      <GstInvoiceView
        order={order}
        storeName={storeSettings?.storeName}
        storeGstin={storeSettings?.storeGstin ?? ''}
        warehouseAddress={storeSettings?.warehouseAddress ?? ''}
      />

      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/products"
          className="rounded-full border border-hairline px-5 py-2.5 text-xs font-medium text-ink hover:bg-stone-soft"
        >
          Continue Shopping
        </Link>
        <Link
          href="/account/orders"
          className="rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-canvas"
        >
          View Order History
        </Link>
      </div>
    </section>
  )
}

export default function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>
}) {
  const { orderNumber } = use(params)
  return (
    <Suspense fallback={<div className="mx-auto max-w-4xl px-4 py-16 text-xs text-muted">Loading receipt…</div>}>
      <OrderConfirmationContent orderNumber={orderNumber} />
    </Suspense>
  )
}
