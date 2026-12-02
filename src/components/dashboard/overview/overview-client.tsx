'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  IndianRupee,
  MessageSquareWarning,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react'
import { formatINR } from '@/lib/commerce/pricing'
import type { AnalyticsPayload } from '@/lib/commerce/analytics'
import type { AppRole } from '@/access/roles'
import { hasPermission } from '@/lib/commerce/rbac'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { StatCard } from '@/components/dashboard/ui/stat-card'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'
import { OverviewCharts } from './overview-charts'

export function OverviewClient({
  initialData,
  userRole,
}: {
  initialData: AnalyticsPayload
  userRole: AppRole
}) {
  const [data, setData] = useState<AnalyticsPayload>(initialData)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canOrders = hasPermission(userRole, 'orders:read')
  const canInventory = hasPermission(userRole, 'inventory:read')
  const canReviews = hasPermission(userRole, 'reviews:moderate')

  const refresh = async () => {
    setRefreshing(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/analytics', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error?.message || 'Failed to load analytics.')
      }
      setData(json.data as AnalyticsPayload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh analytics.')
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Store Operations Overview"
        title="Command Center"
        description="Real-time order pipeline, inventory health, GST revenue, and operational queues."
        actions={
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-hairline bg-surface px-3.5 text-xs font-medium text-ink transition hover:bg-stone-soft disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh Metrics'}
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={refresh} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.canViewFinancials && data.kpis.totalRevenue !== null ? (
          <StatCard
            label="Gross Revenue"
            value={formatINR(data.kpis.totalRevenue)}
            hint={`AOV ${formatINR(data.kpis.averageOrderValue ?? 0)}`}
            icon={<IndianRupee className="h-4 w-4" />}
            tone="accent"
          />
        ) : (
          <StatCard
            label="Total Orders"
            value={data.kpis.totalOrders}
            hint={`${data.kpis.conversionRate}% payment/COD conversion`}
            icon={<ShoppingBag className="h-4 w-4" />}
            tone="accent"
          />
        )}

        <StatCard
          label="Orders & Conversion"
          value={data.kpis.totalOrders}
          hint={`${data.kpis.conversionRate}% paid or COD confirmed`}
          icon={<TrendingUp className="h-4 w-4" />}
        />

        <StatCard
          label="Low Stock SKUs"
          value={data.kpis.lowStockCount}
          hint="Available units at or below threshold"
          icon={<AlertTriangle className="h-4 w-4" />}
          tone={data.kpis.lowStockCount > 0 ? 'warning' : 'success'}
        />

        {data.canViewFinancials ? (
          <StatCard
            label="Customers & Reviews"
            value={data.kpis.totalCustomers}
            hint={`${data.kpis.pendingReviewsCount} pending review(s)`}
            icon={<Users className="h-4 w-4" />}
          />
        ) : (
          <StatCard
            label="Pending Reviews"
            value={data.kpis.pendingReviewsCount}
            hint="Awaiting moderation approval"
            icon={<MessageSquareWarning className="h-4 w-4" />}
            tone={data.kpis.pendingReviewsCount > 0 ? 'warning' : 'default'}
          />
        )}
      </div>

      <OverviewCharts
        canViewFinancials={data.canViewFinancials}
        revenueTrend={data.revenueTrend}
        paymentMix={data.paymentMix}
        statusBreakdown={data.statusBreakdown}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {data.canViewFinancials && (
          <div className="rounded-2xl border border-hairline bg-surface p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl text-ink">Top Products</h2>
                <p className="text-xs text-muted">Ranked by net line revenue</p>
              </div>
              {hasPermission(userRole, 'products:read') && (
                <Link
                  href="/dashboard/products"
                  className="inline-flex items-center gap-1 text-xs font-medium text-bronze hover:underline"
                >
                  Catalog <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            {data.topProducts.length === 0 ? (
              <EmptyState
                title="No sales data yet"
                description="Top performing products will appear once orders are placed."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline font-mono text-[10px] text-muted uppercase">
                      <th className="py-2 pr-3">Product</th>
                      <th className="px-3 py-2 text-right">Units</th>
                      <th className="py-2 pl-3 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.topProducts.map((p) => (
                      <tr key={p.title}>
                        <td className="py-2.5 pr-3 font-medium text-ink">{p.title}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted">
                          {p.units}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono font-medium tabular-nums text-ink">
                          {formatINR(p.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-hairline bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-2xl text-ink">Low Stock Alerts</h2>
              <p className="text-xs text-muted">Active variants below safety threshold</p>
            </div>
            {canInventory && (
              <Link
                href="/dashboard/inventory"
                className="inline-flex items-center gap-1 text-xs font-medium text-bronze hover:underline"
              >
                Manage Stock <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {data.lowStock.length === 0 ? (
            <EmptyState
              title="Healthy inventory levels"
              description="All active variants are currently above their low-stock thresholds."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-hairline font-mono text-[10px] text-muted uppercase">
                    <th className="py-2 pr-3">SKU / Product</th>
                    <th className="px-3 py-2 text-right">Available</th>
                    <th className="px-3 py-2 text-right">Reserved</th>
                    <th className="py-2 pl-3 text-right">Threshold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {data.lowStock.slice(0, 8).map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-ink">{v.productTitle || v.variantTitle}</p>
                        <p className="font-mono text-[11px] text-muted">{v.sku}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {v.availableStock}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted">
                        {v.reservedStock}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-muted">
                        {v.lowStockThreshold}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-hairline bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl text-ink">Recent Orders</h2>
            <p className="text-xs text-muted">Latest customer checkouts across India</p>
          </div>
          <div className="flex items-center gap-3">
            {canReviews && data.kpis.pendingReviewsCount > 0 && (
              <Link
                href="/dashboard/reviews"
                className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 hover:underline dark:text-amber-300"
              >
                {data.kpis.pendingReviewsCount} pending review(s)
              </Link>
            )}
            {canOrders && (
              <Link
                href="/dashboard/orders"
                className="inline-flex items-center gap-1 text-xs font-medium text-bronze hover:underline"
              >
                All Orders <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>

        {data.recentOrders.length === 0 ? (
          <EmptyState
            title="No orders yet"
            description="Orders will appear here as customers complete checkout."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-hairline font-mono text-[10px] text-muted uppercase">
                  <th className="py-2 pr-3">Order</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Payment</th>
                  <th className="px-3 py-2">Date</th>
                  {data.canViewFinancials && <th className="py-2 pl-3 text-right">Total</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.recentOrders.map((o) => (
                  <tr key={String(o.id)} className="hover:bg-stone-soft/40">
                    <td className="py-3 pr-3 font-mono font-medium text-ink">
                      {canOrders ? (
                        <Link
                          href={`/dashboard/orders?q=${encodeURIComponent(String(o.orderNumber ?? ''))}`}
                          className="text-bronze hover:underline"
                        >
                          {String(o.orderNumber)}
                        </Link>
                      ) : (
                        String(o.orderNumber)
                      )}
                    </td>
                    <td className="px-3 py-3 text-muted">{String(o.email ?? '')}</td>
                    <td className="px-3 py-3">
                      <StatusBadge value={String(o.status ?? 'pending_payment')} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge value={String(o.paymentStatus ?? 'pending')} />
                        <span className="font-mono text-[10px] text-muted uppercase">
                          {String(o.paymentMethod ?? '')}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-muted">
                      {o.placedAt
                        ? new Date(String(o.placedAt)).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })
                        : '—'}
                    </td>
                    {data.canViewFinancials && (
                      <td className="py-3 pl-3 text-right font-mono font-medium tabular-nums text-ink">
                        {formatINR(Number(o.grandTotal ?? 0))}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
