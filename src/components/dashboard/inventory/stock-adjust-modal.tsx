'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'

export interface InventoryVariantItem {
  id: string
  sku: string
  title: string
  productTitle: string
  price: number
  stock: number
  reservedStock: number
  availableStock: number
  lowStockThreshold: number
  isActive: boolean
}

export function StockAdjustModal({
  variant,
  onClose,
  onSuccess,
}: {
  variant: InventoryVariantItem | null
  onClose: () => void
  onSuccess: () => void
}) {
  const [delta, setDelta] = useState('10')
  const [note, setNote] = useState('Warehouse cycle count / restock')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (variant) {
      setDelta('10')
      setNote('Warehouse restock')
    }
  }, [variant])

  if (!variant) return null

  const numericDelta = Number(delta)
  const previewStock = Number.isFinite(numericDelta) ? variant.stock + numericDelta : variant.stock

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!Number.isInteger(numericDelta) || numericDelta === 0) {
      toast.error('Enter a non-zero integer adjustment.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: variant.id,
          delta: numericDelta,
          note: note.trim(),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Unable to adjust stock.')
      }
      toast.success(`Updated ${variant.sku} stock to ${json.data?.newStock ?? previewStock}`)
      onSuccess()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Stock adjustment failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] tracking-widest text-muted uppercase">
              Atomic Inventory Adjustment
            </p>
            <h3 className="mt-1 font-display text-2xl text-ink">{variant.sku}</h3>
            <p className="text-xs text-muted">
              {variant.productTitle} · {variant.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted hover:bg-stone-soft hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-hairline bg-canvas p-3 text-center text-xs">
          <div>
            <p className="text-muted">On Hand</p>
            <p className="mt-0.5 font-mono font-semibold text-ink">{variant.stock}</p>
          </div>
          <div>
            <p className="text-muted">Reserved</p>
            <p className="mt-0.5 font-mono font-semibold text-amber-600">{variant.reservedStock}</p>
          </div>
          <div>
            <p className="text-muted">Projected</p>
            <p className="mt-0.5 font-mono font-semibold text-bronze">{previewStock}</p>
          </div>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <label className="block">
            <span className="text-muted">Quantity Delta (positive to add, negative to deduct)</span>
            <input
              type="number"
              step={1}
              required
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
            />
          </label>
          <label className="block">
            <span className="text-muted">Audit Note</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={250}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-xl border border-hairline bg-canvas px-4 text-xs font-medium text-ink hover:bg-stone-soft"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Applying...' : 'Commit Adjustment'}
          </button>
        </div>
      </form>
    </div>
  )
}
