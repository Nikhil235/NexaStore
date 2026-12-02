'use client'

import { useEffect, useState } from 'react'
import { MapPin, ShieldCheck, UserCheck, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { formatINR } from '@/lib/commerce/pricing'
import type { AppRole } from '@/access/roles'
import { SlideOver } from '@/components/dashboard/ui/slide-over'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { ConfirmDialog } from '@/components/dashboard/ui/confirm-dialog'
import { ErrorBanner } from '@/components/dashboard/ui/empty-state'

interface CustomerDetailPayload {
  customer: {
    id: string
    name: string
    email: string
    phone: string
    role: AppRole
    status: 'active' | 'blocked'
    gstin: string
    emailVerified: boolean
    addresses: Array<{
      id?: string
      label?: string
      fullName: string
      phone: string
      line1: string
      line2?: string
      city: string
      state: string
      pincode: string
    }>
    createdAt: string
  }
  orders: Array<{
    id: string
    orderNumber: string
    status: string
    paymentStatus: string
    paymentMethod: string
    grandTotal: number
    placedAt: string
  }>
}

const ROLE_OPTIONS: Array<{ value: AppRole; label: string }> = [
  { value: 'customer', label: 'Customer' },
  { value: 'support_agent', label: 'Support Agent' },
  { value: 'inventory_manager', label: 'Inventory Manager' },
  { value: 'admin', label: 'Store Admin' },
  { value: 'super_admin', label: 'Super Admin' },
]

export function CustomerDetailDrawer({
  customerId,
  currentUserId,
  canManage,
  canAssignRoles,
  onClose,
  onUpdated,
}: {
  customerId: string | null
  currentUserId: string
  canManage: boolean
  canAssignRoles: boolean
  onClose: () => void
  onUpdated: () => void
}) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<CustomerDetailPayload | null>(null)
  const [pendingRole, setPendingRole] = useState<AppRole>('customer')
  const [confirmAction, setConfirmAction] = useState<'block' | 'unblock' | 'role' | null>(null)

  const loadCustomer = async (id: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/customers/${id}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error?.message || 'Unable to load customer profile.')
      }
      const d = json.data as CustomerDetailPayload
      setDetail(d)
      setPendingRole(d.customer.role)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load profile.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!customerId) {
      setDetail(null)
      return
    }
    void loadCustomer(customerId)
  }, [customerId])

  const executeMutation = async () => {
    if (!customerId || !confirmAction || !detail) return
    setSaving(true)
    try {
      const body =
        confirmAction === 'role'
          ? { id: customerId, role: pendingRole }
          : { id: customerId, status: confirmAction === 'block' ? 'blocked' : 'active' }

      const res = await fetch('/api/admin/customers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Unable to update user.')
      }
      toast.success(
        confirmAction === 'role'
          ? `Role updated to ${pendingRole}`
          : confirmAction === 'block'
            ? 'Account blocked'
            : 'Account reactivated',
      )
      setConfirmAction(null)
      await loadCustomer(customerId)
      onUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed.')
    } finally {
      setSaving(false)
    }
  }

  const cust = detail?.customer
  const isSelf = cust?.id === currentUserId

  return (
    <>
      <SlideOver
        open={Boolean(customerId)}
        onClose={onClose}
        title={cust ? cust.name || cust.email : 'Customer Profile'}
        subtitle={cust ? `${cust.email} · Joined ${new Date(cust.createdAt).toLocaleDateString('en-IN')}` : 'Loading...'}
      >
        {loading && (
          <div className="space-y-4 animate-pulse">
            <div className="h-24 rounded-2xl bg-stone-soft" />
            <div className="h-44 rounded-2xl bg-stone-soft" />
          </div>
        )}

        {error && <ErrorBanner message={error} onRetry={() => customerId && void loadCustomer(customerId)} />}

        {!loading && cust && detail && (
          <div className="space-y-6 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={cust.role} />
                <StatusBadge value={cust.status} />
                {cust.gstin && (
                  <span className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 font-mono text-[10px] text-ink">
                    GSTIN {cust.gstin}
                  </span>
                )}
              </div>
              {canManage && !isSelf && (
                <button
                  type="button"
                  onClick={() => setConfirmAction(cust.status === 'active' ? 'block' : 'unblock')}
                  className={
                    cust.status === 'active'
                      ? 'inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300'
                      : 'inline-flex h-8 items-center gap-1.5 rounded-xl border border-sage/30 bg-sage/10 px-3 font-medium text-sage'
                  }
                >
                  {cust.status === 'active' ? (
                    <>
                      <UserX className="h-3.5 w-3.5" />
                      Block User
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5" />
                      Unblock User
                    </>
                  )}
                </button>
              )}
            </div>

            {canAssignRoles && (
              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-bronze" />
                  <p className="font-mono text-[10px] tracking-wider text-muted uppercase">
                    RBAC Role Assignment (Super Admin)
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <select
                    value={pendingRole}
                    disabled={isSelf}
                    onChange={(e) => setPendingRole(e.target.value as AppRole)}
                    className="h-9 flex-1 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink disabled:opacity-60"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isSelf || pendingRole === cust.role}
                    onClick={() => setConfirmAction('role')}
                    className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-40"
                  >
                    Update Role
                  </button>
                </div>
                {isSelf && (
                  <p className="mt-2 text-[11px] text-muted">
                    You cannot modify your own active Super Admin role or status.
                  </p>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-hairline bg-surface p-4">
              <p className="mb-3 font-mono text-[10px] tracking-wider text-muted uppercase">
                Saved Addresses ({cust.addresses.length})
              </p>
              {cust.addresses.length === 0 ? (
                <p className="text-muted">No saved delivery addresses.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {cust.addresses.map((addr, idx) => (
                    <div key={addr.id ?? idx} className="rounded-xl border border-hairline bg-canvas p-3">
                      <div className="flex items-center gap-1.5 font-semibold text-ink">
                        <MapPin className="h-3.5 w-3.5 text-bronze" />
                        <span>{addr.label || 'Address'}</span>
                      </div>
                      <p className="mt-1 text-ink">{addr.fullName}</p>
                      <p className="text-muted">
                        {addr.line1}
                        {addr.line2 ? `, ${addr.line2}` : ''}
                      </p>
                      <p className="text-muted">
                        {addr.city}, {addr.state} — {addr.pincode}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-muted">{addr.phone}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-hairline bg-surface p-4">
              <p className="mb-3 font-mono text-[10px] tracking-wider text-muted uppercase">
                Order History ({detail.orders.length})
              </p>
              {detail.orders.length === 0 ? (
                <p className="text-muted">No orders placed under this account yet.</p>
              ) : (
                <div className="divide-y divide-hairline">
                  {detail.orders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="font-mono font-semibold text-ink">{o.orderNumber}</p>
                        <p className="font-mono text-[11px] text-muted">
                          {new Date(o.placedAt).toLocaleDateString('en-IN')} · {o.paymentMethod.toUpperCase()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge value={o.status} />
                        <span className="font-mono font-semibold tabular-nums text-ink">
                          {formatINR(o.grandTotal)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOver>

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction === 'role'
            ? `Change role for ${cust?.email}?`
            : confirmAction === 'block'
              ? `Block ${cust?.email}?`
              : `Unblock ${cust?.email}?`
        }
        description={
          confirmAction === 'role'
            ? `This will assign the "${pendingRole}" RBAC role immediately on their next server request.`
            : confirmAction === 'block'
              ? 'Blocked accounts cannot sign in or access the dashboard or checkout.'
              : 'Reactivating restores normal sign-in privileges.'
        }
        confirmLabel="Confirm Change"
        variant={confirmAction === 'block' ? 'danger' : 'primary'}
        loading={saving}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void executeMutation()}
      />
    </>
  )
}
