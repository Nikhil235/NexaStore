'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Package } from 'lucide-react'
import { formatINR } from '@/lib/commerce/pricing'

interface OrderSummary {
  id: string
  orderNumber: string
  invoiceNumber: string
  status: string
  paymentStatus: string
  paymentMethod: string
  grandTotal: number
  placedAt: string
  items?: Array<{ titleSnapshot: string; quantity: number }>
}

export default function AccountOrdersPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/orders', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setOrders(json.data.orders)
      })
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink">Orders & GST Tax Invoices</h1>
        <p className="mt-1 text-xs text-muted">
          Track dispatches, download GST invoices, or initiate 14-day returns.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-muted">Loading order history…</p>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-hairline bg-surface p-12 text-center">
          <Package className="mx-auto h-8 w-8 text-muted" />
          <p className="mt-3 text-sm font-medium text-ink">No orders placed yet</p>
          <Link
            href="/products"
            className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-xs font-medium text-canvas"
          >
            Explore Catalog
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface p-5"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-ink">
                    {order.orderNumber}
                  </span>
                  <span className="rounded-full bg-stone-soft px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink uppercase">
                    {order.status.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-[10px] text-muted uppercase">
                    {order.paymentMethod} · {order.paymentStatus.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  {(order.items ?? [])
                    .map((i) => `${i.titleSnapshot} × ${i.quantity}`)
                    .join(', ')}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted">
                  Placed{' '}
                  {new Date(order.placedAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}{' '}
                  · Invoice {order.invoiceNumber}
                </p>
              </div>
              <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-end">
                <span className="font-mono text-base font-semibold text-ink">
                  {formatINR(order.grandTotal)}
                </span>
                <Link
                  href={`/account/orders/${order.orderNumber}`}
                  className="inline-flex items-center gap-1 rounded-full border border-hairline px-4 py-2 text-xs font-medium text-ink hover:border-ink"
                >
                  Details & Invoice
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
