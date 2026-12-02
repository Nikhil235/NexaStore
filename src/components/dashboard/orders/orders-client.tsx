'use client'

import { useCallback, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { formatINR } from '@/lib/commerce/pricing'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'
import { OrderDetailDrawer } from './order-detail-drawer'

interface OrderSummary {
  id: string
  orderNumber: string
  invoiceNumber: string
  email: string
  status: string
  paymentStatus: string
  paymentMethod: string
  fulfillmentStatus: string
  grandTotal: number
  placedAt: string
}

const STATUS_FILTERS = [
  { label: 'All Statuses', value: 'all' },
  { label: 'Pending Payment', value: 'pending_payment' },
  { label: 'Payment Failed', value: 'payment_failed' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'Processing', value: 'processing' },
  { label: 'Shipped', value: 'shipped' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Return Requested', value: 'return_requested' },
  { label: 'Cancelled', value: 'cancelled' },
  { label: 'Refunded', value: 'refunded' },
]

export function OrdersClient({
  canFulfill,
  canRefund,
  initialQuery = '',
}: {
  canFulfill: boolean
  canRefund: boolean
  initialQuery?: string
}) {
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [q, setQ] = useState(initialQuery)
  const [status, setStatus] = useState('all')
  const [paymentStatus, setPaymentStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (status !== 'all') params.set('status', status)
      if (paymentStatus !== 'all') params.set('paymentStatus', paymentStatus)
      params.set('page', String(page))
      params.set('limit', '20')

      const res = await fetch(`/api/admin/orders?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load orders.')
      }
      setOrders((json.data?.orders ?? []) as OrderSummary[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.orders?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch orders.')
    } finally {
      setLoading(false)
    }
  }, [q, status, paymentStatus, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchOrders()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchOrders])

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Order Fulfillment & Refunds"
        title="Orders"
        description="Inspect order breakdowns, dispatch shipments with courier AWB tracking, print GST invoices, and process refunds."
      />

      <DataTableToolbar
        searchValue={q}
        onSearchChange={(val) => {
          setQ(val)
          setPage(1)
        }}
        searchPlaceholder="Search order #, invoice #, email, phone..."
        onRefresh={() => void fetchOrders()}
        refreshing={loading}
        filters={
          <>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
              aria-label="Filter by order status"
              className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>

            <select
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value)
                setPage(1)
              }}
              aria-label="Filter by payment status"
              className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              <option value="all">All Payment States</option>
              <option value="paid">Paid</option>
              <option value="cod_pending">COD Pending</option>
              <option value="cod_collected">COD Collected</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchOrders()} />}

      <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
        {loading && orders.length === 0 ? (
          <div className="space-y-3 p-6 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 rounded-xl bg-stone-soft" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching orders"
              description="Try clearing your search or status filter."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                  <th className="px-4 py-3">Order / Invoice</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Order Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Fulfillment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {orders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedOrderId(o.id)}
                    className="cursor-pointer transition hover:bg-stone-soft/40"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-mono font-semibold text-ink">{o.orderNumber}</p>
                      <p className="font-mono text-[11px] text-muted">{o.invoiceNumber}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-ink">{o.email}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {o.placedAt
                          ? new Date(o.placedAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge value={o.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge value={o.paymentStatus} />
                        <span className="font-mono text-[10px] text-muted uppercase">
                          {o.paymentMethod}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge value={o.fulfillmentStatus || 'unfulfilled'} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-ink">
                      {formatINR(Number(o.grandTotal ?? 0))}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedOrderId(o.id)
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 font-medium text-ink hover:bg-stone-soft"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={meta.totalPages}
          totalDocs={meta.totalDocs}
          onPageChange={setPage}
        />
      </div>

      <OrderDetailDrawer
        orderId={selectedOrderId}
        canFulfill={canFulfill}
        canRefund={canRefund}
        onClose={() => setSelectedOrderId(null)}
        onUpdated={() => void fetchOrders()}
      />
    </div>
  )
}
