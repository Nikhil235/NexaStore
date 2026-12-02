'use client'

import { useCallback, useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { ErrorBanner } from '@/components/dashboard/ui/empty-state'
import { SettingsExtensions } from './settings-extensions'

interface StoreSettingsForm {
  storeName: string
  tagline: string
  supportEmail: string
  supportPhone: string
  warehouseCity: string
  warehouseState: string
  storeGstin: string
  warehouseAddress: string
  currency: string
  currencySymbol: string
  defaultGstRate: number
  freeShippingThreshold: number
  standardShippingFee: number
  expressShippingFee: number
  standardEtaDays: string
  expressEtaDays: string
  codEnabled: boolean
  codFee: number
  codMinOrder: number
  codMaxOrder: number
  reservationTtlMinutes: number
  allowGuestCheckout: boolean
  restoreInventoryOnRefund: boolean
}

export function SettingsClient() {
  const [form, setForm] = useState<StoreSettingsForm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchSettings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/settings', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success || !json.data?.storeSettings) {
        throw new Error(json?.error?.message || 'Failed to load store settings.')
      }
      setForm(json.data.storeSettings as StoreSettingsForm)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchSettings()
  }, [fetchSettings])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    setSaving(true)
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'store-settings',
          data: {
            storeName: form.storeName,
            tagline: form.tagline,
            supportEmail: form.supportEmail,
            supportPhone: form.supportPhone,
            warehouseCity: form.warehouseCity,
            warehouseState: form.warehouseState,
            storeGstin: form.storeGstin,
            warehouseAddress: form.warehouseAddress,
            currency: form.currency,
            currencySymbol: form.currencySymbol,
            defaultGstRate: Number(form.defaultGstRate),
            freeShippingThreshold: Number(form.freeShippingThreshold),
            standardShippingFee: Number(form.standardShippingFee),
            expressShippingFee: Number(form.expressShippingFee),
            standardEtaDays: form.standardEtaDays,
            expressEtaDays: form.expressEtaDays,
            codEnabled: Boolean(form.codEnabled),
            codFee: Number(form.codFee),
            codMinOrder: Number(form.codMinOrder),
            codMaxOrder: Number(form.codMaxOrder),
            reservationTtlMinutes: Number(form.reservationTtlMinutes),
            allowGuestCheckout: Boolean(form.allowGuestCheckout),
            restoreInventoryOnRefund: Boolean(form.restoreInventoryOnRefund),
          },
        }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to update store settings.')
      }
      toast.success('Store settings saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Store Configuration"
        title="Store Settings"
        description="Configure GST supplier identity, shipping tiers, Cash on Delivery limits, and checkout stock-hold TTL."
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchSettings()} />}

      {loading && (
        <div className="h-80 animate-pulse rounded-2xl border border-hairline bg-surface" />
      )}

      {!loading && form && (
        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
            <h2 className="font-display text-2xl text-ink">Identity & Support</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-muted">Store Name *</span>
                <input
                  type="text"
                  required
                  value={form.storeName}
                  onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Tagline</span>
                <input
                  type="text"
                  value={form.tagline ?? ''}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Support Email *</span>
                <input
                  type="email"
                  required
                  value={form.supportEmail}
                  onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Support Phone *</span>
                <input
                  type="text"
                  required
                  value={form.supportPhone}
                  onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
            <h2 className="font-display text-2xl text-ink">Warehouse & GST Tax Profile</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="text-muted">Store GSTIN *</span>
                <input
                  type="text"
                  required
                  value={form.storeGstin}
                  onChange={(e) => setForm({ ...form, storeGstin: e.target.value.toUpperCase() })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-ink uppercase"
                />
              </label>
              <label className="block">
                <span className="text-muted">Warehouse City *</span>
                <input
                  type="text"
                  required
                  value={form.warehouseCity}
                  onChange={(e) => setForm({ ...form, warehouseCity: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Warehouse State *</span>
                <input
                  type="text"
                  required
                  value={form.warehouseState}
                  onChange={(e) => setForm({ ...form, warehouseState: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="block sm:col-span-3">
                <span className="text-muted">Warehouse Full Address *</span>
                <input
                  type="text"
                  required
                  value={form.warehouseAddress}
                  onChange={(e) => setForm({ ...form, warehouseAddress: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Default GST Rate (%)</span>
                <input
                  type="number"
                  min={0}
                  max={28}
                  value={form.defaultGstRate}
                  onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
            <h2 className="font-display text-2xl text-ink">Shipping & COD Rules</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="text-muted">Free Shipping Threshold (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={form.freeShippingThreshold}
                  onChange={(e) => setForm({ ...form, freeShippingThreshold: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Standard Shipping Fee (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={form.standardShippingFee}
                  onChange={(e) => setForm({ ...form, standardShippingFee: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Express Shipping Fee (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={form.expressShippingFee}
                  onChange={(e) => setForm({ ...form, expressShippingFee: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Standard ETA</span>
                <input
                  type="text"
                  value={form.standardEtaDays}
                  onChange={(e) => setForm({ ...form, standardEtaDays: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Express ETA</span>
                <input
                  type="text"
                  value={form.expressEtaDays}
                  onChange={(e) => setForm({ ...form, expressEtaDays: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">Reservation Hold TTL (min)</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={form.reservationTtlMinutes}
                  onChange={(e) => setForm({ ...form, reservationTtlMinutes: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">COD Fee (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={form.codFee}
                  onChange={(e) => setForm({ ...form, codFee: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">COD Min Order (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={form.codMinOrder}
                  onChange={(e) => setForm({ ...form, codMinOrder: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
              <label className="block">
                <span className="text-muted">COD Max Order (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={form.codMaxOrder}
                  onChange={(e) => setForm({ ...form, codMaxOrder: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border border-hairline bg-canvas px-3 text-ink"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-6 pt-2">
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(form.codEnabled)}
                  onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })}
                />
                Enable Cash on Delivery (COD)
              </label>
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(form.allowGuestCheckout)}
                  onChange={(e) => setForm({ ...form, allowGuestCheckout: e.target.checked })}
                />
                Allow Guest Checkout
              </label>
              <label className="flex items-center gap-2 text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(form.restoreInventoryOnRefund)}
                  onChange={(e) => setForm({ ...form, restoreInventoryOnRefund: e.target.checked })}
                />
                Restore Stock by Default on Refunds
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Store Settings'}
            </button>
          </div>
        </form>
      )}

      <SettingsExtensions />
    </div>
  )
}
