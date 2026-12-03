'use client'

import { useState } from 'react'
import { MapPin, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useStorefront } from '@/components/providers/storefront-provider'
import { INDIAN_STATES } from '@/lib/commerce/pricing'

export default function AccountAddressesPage() {
  const { user, refreshAuth } = useStorefront()
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    label: 'Office',
    fullName: '',
    phone: '',
    line1: '',
    line2: '',
    landmark: '',
    city: '',
    state: 'Karnataka',
    pincode: '',
    isDefaultShipping: false,
  })

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/account/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Could not save address.')
        return
      }
      await refreshAuth()
      setShowForm(false)
      toast.success('Address saved')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/account/addresses?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (res.ok) {
      await refreshAuth()
      toast.success('Address removed')
    }
  }

  const addresses = user?.addresses ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink">Saved Indian Addresses</h1>
          <p className="mt-1 text-xs text-muted">Manage default shipping & billing destinations.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Address
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAdd}
          className="grid grid-cols-1 gap-4 rounded-2xl border border-hairline bg-surface p-4 sm:grid-cols-2 sm:p-6"
        >
          <input
            required
            placeholder="Label (Home / Studio)"
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs"
          />
          <input
            required
            placeholder="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs"
          />
          <input
            required
            placeholder="Phone (+91 98765 43210)"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-xs"
          />
          <input
            required
            maxLength={6}
            placeholder="6-Digit Pincode"
            value={form.pincode}
            onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-xs"
          />
          <input
            required
            placeholder="Flat / Street Address"
            value={form.line1}
            onChange={(e) => setForm({ ...form, line1: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs sm:col-span-2"
          />
          <input
            placeholder="Area / Locality"
            value={form.line2}
            onChange={(e) => setForm({ ...form, line2: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs"
          />
          <input
            placeholder="Landmark (Optional)"
            value={form.landmark}
            onChange={(e) => setForm({ ...form, landmark: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs"
          />
          <input
            required
            placeholder="City"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs"
          />
          <select
            value={form.state}
            onChange={(e) => setForm({ ...form, state: e.target.value })}
            className="rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-xs"
          >
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-full border border-hairline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-ink px-5 py-2 text-xs font-medium text-canvas"
            >
              {saving ? 'Saving…' : 'Save Address'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {addresses.map((addr, idx) => (
          <div
            key={addr.id ?? idx}
            className="flex flex-col justify-between rounded-2xl border border-hairline bg-surface p-5 text-xs"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <MapPin className="h-3.5 w-3.5 text-bronze" />
                  {addr.label || 'Address'}
                </span>
                {addr.isDefaultShipping && (
                  <span className="rounded-full bg-sage/10 px-2 py-0.5 font-mono text-[10px] text-sage">
                    Default
                  </span>
                )}
              </div>
              <p className="mt-2 font-medium text-ink">{addr.fullName}</p>
              <p className="mt-0.5 text-muted">
                {addr.line1}
                {addr.line2 ? `, ${addr.line2}` : ''}
              </p>
              {addr.landmark && <p className="text-muted">Landmark: {addr.landmark}</p>}
              <p className="text-muted">
                {addr.city}, {addr.state} — {addr.pincode}
              </p>
              <p className="mt-1 font-mono text-muted">{addr.phone}</p>
            </div>
            {addr.id && (
              <div className="mt-4 border-t border-hairline pt-3">
                <button
                  type="button"
                  onClick={() => void handleDelete(addr.id!)}
                  className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  Remove
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
