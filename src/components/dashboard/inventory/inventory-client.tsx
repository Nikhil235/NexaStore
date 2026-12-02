'use client'

import { useCallback, useEffect, useState } from 'react'
import { Plus, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'
import { StockAdjustModal, type InventoryVariantItem } from './stock-adjust-modal'

interface ReservationRow {
  id: string
  reservationKey: string
  variantSku: string
  variantTitle: string
  orderNumber: string
  quantity: number
  status: string
  expiresAt: string
}

interface MovementRow {
  id: string
  sku: string
  productTitle: string
  changeQuantity: number
  previousStock: number
  newStock: number
  reason: string
  referenceId: string
  note: string
  createdAt: string
}

export function InventoryClient({ canWrite }: { canWrite: boolean }) {
  const [tab, setTab] = useState<'stock' | 'reservations' | 'movements'>('stock')
  const [variants, setVariants] = useState<InventoryVariantItem[]>([])
  const [reservations, setReservations] = useState<ReservationRow[]>([])
  const [movements, setMovements] = useState<MovementRow[]>([])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<InventoryVariantItem | null>(null)
  const [quickSavingId, setQuickSavingId] = useState<string | null>(null)

  const fetchInventory = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (filter !== 'all') params.set('filter', filter)
      params.set('page', String(page))
      params.set('limit', '50')

      const res = await fetch(`/api/admin/inventory?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load inventory.')
      }
      setVariants((json.data?.variants ?? []) as InventoryVariantItem[])
      setReservations((json.data?.reservations ?? []) as ReservationRow[])
      setMovements((json.data?.movements ?? []) as MovementRow[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.variants?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch inventory.')
    } finally {
      setLoading(false)
    }
  }, [q, filter, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchInventory()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchInventory])

  const handleQuickRestock = async (variant: InventoryVariantItem, delta: number) => {
    setQuickSavingId(variant.id)
    try {
      const res = await fetch('/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: variant.id,
          delta,
          note: `Quick restock (+${delta}) from inventory console`,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Quick restock failed.')
      }
      toast.success(`Added +${delta} units to ${variant.sku}`)
      void fetchInventory()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Restock failed.')
    } finally {
      setQuickSavingId(null)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Stock & Checkout Holds"
        title="Inventory Control"
        description="Monitor sellable stock, inspect active checkout reservations, and record atomic stock adjustments."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-hairline bg-surface p-1 text-xs">
            {(['stock', 'reservations', 'movements'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-lg px-3 py-1.5 font-medium capitalize transition ${
                  tab === t ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
                }`}
              >
                {t === 'reservations'
                  ? `Reservations (${reservations.length})`
                  : t === 'movements'
                    ? `Movements (${movements.length})`
                    : 'Stock Levels'}
              </button>
            ))}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchInventory()} />}

      {tab === 'stock' && (
        <>
          <DataTableToolbar
            searchValue={q}
            onSearchChange={(val) => {
              setQ(val)
              setPage(1)
            }}
            searchPlaceholder="Search SKU, variant, or product..."
            onRefresh={() => void fetchInventory()}
            refreshing={loading}
            filters={
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value as 'all' | 'low' | 'out')
                  setPage(1)
                }}
                className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
              >
                <option value="all">All Variants</option>
                <option value="low">Low Stock Alerts</option>
                <option value="out">Out of Stock</option>
              </select>
            }
          />

          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {variants.length === 0 && !loading ? (
              <div className="p-6">
                <EmptyState
                  title="No matching variants"
                  description="Adjust your stock filter or SKU search query."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                      <th className="px-4 py-3">SKU / Item</th>
                      <th className="px-4 py-3 text-right">Price</th>
                      <th className="px-4 py-3 text-right">On Hand</th>
                      <th className="px-4 py-3 text-right">Reserved</th>
                      <th className="px-4 py-3 text-right">Available</th>
                      <th className="px-4 py-3">Health</th>
                      {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {variants.map((v) => {
                      const health =
                        v.availableStock <= 0
                          ? 'out'
                          : v.availableStock <= v.lowStockThreshold
                            ? 'low'
                            : 'healthy'
                      return (
                        <tr key={v.id} className="hover:bg-stone-soft/40">
                          <td className="px-4 py-3">
                            <p className="font-mono font-semibold text-ink">{v.sku}</p>
                            <p className="text-muted">
                              {v.productTitle} · {v.title}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">
                            {formatINR(v.price)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">
                            {v.stock}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-600">
                            {v.reservedStock}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-ink">
                            {v.availableStock}
                          </td>
                          <td className="px-4 py-3">
                            {health === 'out' && (
                              <StatusBadge value="failed" label="Out of stock" />
                            )}
                            {health === 'low' && (
                              <StatusBadge value="pending" label={`Low (≤ ${v.lowStockThreshold})`} />
                            )}
                            {health === 'healthy' && (
                              <StatusBadge value="active" label="In Stock" />
                            )}
                          </td>
                          {canWrite && (
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={quickSavingId === v.id}
                                  onClick={() => void handleQuickRestock(v, 10)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[11px] font-medium text-ink hover:bg-stone-soft disabled:opacity-50"
                                >
                                  <Plus className="h-3 w-3" />
                                  10
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setAdjustTarget(v)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-ink px-2.5 text-xs font-medium text-canvas hover:opacity-90"
                                >
                                  <SlidersHorizontal className="h-3 w-3" />
                                  Adjust
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })}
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
        </>
      )}

      {tab === 'reservations' && (
        <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
          {reservations.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No active checkout reservations"
                description="All expired checkout holds have been released automatically."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                    <th className="px-4 py-3">SKU / Variant</th>
                    <th className="px-4 py-3">Order #</th>
                    <th className="px-4 py-3 text-right">Held Qty</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Expires At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {reservations.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-ink">{r.variantSku}</p>
                        <p className="text-muted">{r.variantTitle}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-ink">{r.orderNumber || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-ink">
                        {r.quantity}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={r.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {r.expiresAt ? new Date(r.expiresAt).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'movements' && (
        <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
          {movements.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No inventory movements yet"
                description="Stock adjustments, checkout reservations, and order deductions are logged here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                    <th className="px-4 py-3">SKU / Product</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3 text-right">Delta</th>
                    <th className="px-4 py-3 text-right">Before → After</th>
                    <th className="px-4 py-3">Reference / Note</th>
                    <th className="px-4 py-3">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-ink">{m.sku || '—'}</p>
                        <p className="text-muted">{m.productTitle}</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={m.reason} />
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          m.changeQuantity > 0
                            ? 'text-sage'
                            : m.changeQuantity < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-muted'
                        }`}
                      >
                        {m.changeQuantity > 0 ? `+${m.changeQuantity}` : m.changeQuantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-muted">
                        {m.previousStock} → <strong className="text-ink">{m.newStock}</strong>
                      </td>
                      <td className="px-4 py-3 text-muted">
                        <span className="font-mono text-ink">{m.referenceId}</span>{' '}
                        {m.note ? `· ${m.note}` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {m.createdAt ? new Date(m.createdAt).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <StockAdjustModal
        variant={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onSuccess={() => void fetchInventory()}
      />
    </div>
  )
}
