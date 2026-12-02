'use client'

import { useCallback, useEffect, useState } from 'react'
import { Edit3, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { ConfirmDialog } from '@/components/dashboard/ui/confirm-dialog'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'

interface CouponDoc {
  id: string
  code: string
  description?: string
  type: 'percentage' | 'fixed'
  value: number
  maxDiscountAmount?: number | null
  minOrderAmount: number
  maxUses?: number | null
  usedCount: number
  startsAt?: string | null
  expiresAt?: string | null
  isActive: boolean
}

function toDateInput(iso?: string | null): string {
  if (!iso) return ''
  return String(iso).slice(0, 10)
}

export function CouponsClient() {
  const [coupons, setCoupons] = useState<CouponDoc[]>([])
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<CouponDoc | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<CouponDoc | null>(null)

  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<'percentage' | 'fixed'>('percentage')
  const [value, setValue] = useState('10')
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('')
  const [minOrderAmount, setMinOrderAmount] = useState('0')
  const [maxUses, setMaxUses] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [isActive, setIsActive] = useState(true)

  const fetchCoupons = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      params.set('page', String(page))
      params.set('limit', '25')

      const res = await fetch(`/api/admin/coupons?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load coupons.')
      }
      setCoupons((json.data?.coupons ?? []) as CouponDoc[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.coupons?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch coupons.')
    } finally {
      setLoading(false)
    }
  }, [q, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCoupons()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchCoupons])

  const openModal = (coupon: CouponDoc | null) => {
    setEditing(coupon)
    if (coupon) {
      setCode(coupon.code)
      setDescription(coupon.description ?? '')
      setType(coupon.type)
      setValue(String(coupon.value))
      setMaxDiscountAmount(coupon.maxDiscountAmount ? String(coupon.maxDiscountAmount) : '')
      setMinOrderAmount(String(coupon.minOrderAmount ?? 0))
      setMaxUses(coupon.maxUses ? String(coupon.maxUses) : '')
      setStartsAt(toDateInput(coupon.startsAt))
      setExpiresAt(toDateInput(coupon.expiresAt))
      setIsActive(coupon.isActive !== false)
    } else {
      setCode('')
      setDescription('')
      setType('percentage')
      setValue('10')
      setMaxDiscountAmount('')
      setMinOrderAmount('1999')
      setMaxUses('100')
      setStartsAt('')
      setExpiresAt('')
      setIsActive(true)
    }
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const body = {
        ...(editing ? { id: editing.id } : {}),
        code: code.trim().toUpperCase(),
        description: description.trim(),
        type,
        value: Number(value),
        maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : null,
        minOrderAmount: Number(minOrderAmount) || 0,
        maxUses: maxUses ? Number(maxUses) : null,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString() : null,
        isActive,
      }
      const res = await fetch('/api/admin/coupons', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Unable to save coupon.')
      }
      toast.success(editing ? `Updated ${body.code}` : `Created ${body.code}`)
      setModalOpen(false)
      void fetchCoupons()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (c: CouponDoc) => {
    try {
      const res = await fetch('/api/admin/coupons', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, isActive: !c.isActive }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Toggle failed.')
      }
      toast.success(`${c.code} ${!c.isActive ? 'activated' : 'paused'}`)
      void fetchCoupons()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update status.')
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      const res = await fetch(`/api/admin/coupons?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Delete failed.')
      }
      toast.success(`Deleted ${deleteTarget.code}`)
      setDeleteTarget(null)
      void fetchCoupons()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Promotions & Rules"
        title="Discounts & Coupons"
        description="Configure promotional codes, percentage/flat INR rules, minimum subtotal floors, caps, and expiry windows."
        actions={
          <button
            type="button"
            onClick={() => openModal(null)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            New Coupon
          </button>
        }
      />

      <DataTableToolbar
        searchValue={q}
        onSearchChange={(val) => {
          setQ(val)
          setPage(1)
        }}
        searchPlaceholder="Search coupon code or description..."
        onRefresh={() => void fetchCoupons()}
        refreshing={loading}
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchCoupons()} />}

      <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
        {coupons.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              title="No coupons found"
              description="Create a promotional coupon code to offer percentage or flat INR discounts."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3 text-right">Min Order</th>
                  <th className="px-4 py-3 text-right">Usage</th>
                  <th className="px-4 py-3">Validity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {coupons.map((c) => (
                  <tr key={c.id} className="hover:bg-stone-soft/40">
                    <td className="px-4 py-3.5">
                      <p className="font-mono font-semibold text-bronze">{c.code}</p>
                      {c.description && <p className="text-muted">{c.description}</p>}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-ink">
                      {c.type === 'percentage'
                        ? `${c.value}%${c.maxDiscountAmount ? ` (up to ${formatINR(c.maxDiscountAmount)})` : ''}`
                        : formatINR(c.value)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink">
                      {formatINR(c.minOrderAmount ?? 0)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-muted">
                      {c.usedCount} / {c.maxUses ?? '∞'}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-muted">
                      {c.expiresAt
                        ? `Expires ${new Date(c.expiresAt).toLocaleDateString('en-IN')}`
                        : 'No expiry'}
                    </td>
                    <td className="px-4 py-3.5">
                      <button type="button" onClick={() => void handleToggleActive(c)}>
                        <StatusBadge
                          value={c.isActive ? 'active' : 'inactive'}
                          label={c.isActive ? 'Active' : 'Paused'}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 font-medium text-ink hover:bg-stone-soft"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="inline-flex h-8 items-center rounded-lg border border-hairline bg-canvas px-2.5 text-muted hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl border border-hairline bg-surface p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <h3 className="font-display text-2xl text-ink">
                {editing ? `Edit Coupon ${editing.code}` : 'Create Coupon'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-muted hover:bg-stone-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="block">
                <span className="text-muted">Code *</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="NEXA15"
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-ink uppercase"
                />
              </label>
              <label className="block">
                <span className="text-muted">Discount Type</span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'percentage' | 'fixed')}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (INR)</option>
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="text-muted">Description</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="10% off orders above ₹2,999"
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">
                  {type === 'percentage' ? 'Percentage (%) *' : 'Flat Discount (₹) *'}
                </span>
                <input
                  type="number"
                  required
                  min={1}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Max Discount Cap (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={maxDiscountAmount}
                  onChange={(e) => setMaxDiscountAmount(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Min Order Subtotal (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={minOrderAmount}
                  onChange={(e) => setMinOrderAmount(e.target.value)}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Max Total Uses</span>
                <input
                  type="number"
                  min={1}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  placeholder="Unlimited"
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Starts At</span>
                <input
                  type="date"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Expires At</span>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="flex items-center gap-2 text-ink sm:col-span-2">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Coupon is active
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-9 items-center rounded-xl border border-hairline bg-canvas px-4 text-xs font-medium text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-xs font-medium text-canvas disabled:opacity-50"
              >
                {saving ? 'Saving...' : editing ? 'Save Coupon' : 'Create Coupon'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete coupon "${deleteTarget?.code}"?`}
        description="Customers will no longer be able to apply this coupon code at checkout."
        confirmLabel="Delete Coupon"
        variant="danger"
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}
