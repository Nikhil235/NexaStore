'use client'

import { useCallback, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { formatINR } from '@/lib/commerce/pricing'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'
import { CustomerDetailDrawer } from './customer-detail-drawer'

interface CustomerSummary {
  id: string
  name: string
  email: string
  phone: string
  role: string
  status: string
  gstin: string
  addressCount: number
  orderCount: number
  totalSpend: number
  createdAt: string
}

export function CustomersClient({
  currentUserId,
  canManage,
  canAssignRoles,
}: {
  currentUserId: string
  canManage: boolean
  canAssignRoles: boolean
}) {
  const [customers, setCustomers] = useState<CustomerSummary[]>([])
  const [q, setQ] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const fetchCustomers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (role !== 'all') params.set('role', role)
      if (status !== 'all') params.set('status', status)
      params.set('page', String(page))
      params.set('limit', '25')

      const res = await fetch(`/api/admin/customers?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load customers.')
      }
      setCustomers((json.data?.customers ?? []) as CustomerSummary[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.customers?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.')
    } finally {
      setLoading(false)
    }
  }, [q, role, status, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCustomers()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchCustomers])

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Accounts & Staff Access"
        title="Customers & Roles"
        description="View customer lifetime spend, saved Indian GST/delivery details, account status, and staff RBAC assignments."
      />

      <DataTableToolbar
        searchValue={q}
        onSearchChange={(val) => {
          setQ(val)
          setPage(1)
        }}
        searchPlaceholder="Search name, email, or phone..."
        onRefresh={() => void fetchCustomers()}
        refreshing={loading}
        filters={
          <>
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              <option value="all">All Roles</option>
              <option value="customer">Customer</option>
              <option value="support_agent">Support Agent</option>
              <option value="inventory_manager">Inventory Manager</option>
              <option value="admin">Store Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="blocked">Blocked</option>
            </select>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchCustomers()} />}

      <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
        {customers.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              title="No accounts found"
              description="Try clearing your search or role filter."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Lifetime Spend</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className="cursor-pointer transition hover:bg-stone-soft/40"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-ink">{c.name || 'Unnamed User'}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {c.email} {c.phone ? `· ${c.phone}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge value={c.role} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge value={c.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink">
                      {c.orderCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-ink">
                      {formatINR(c.totalSpend)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedId(c.id)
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

      <CustomerDetailDrawer
        customerId={selectedId}
        currentUserId={currentUserId}
        canManage={canManage}
        canAssignRoles={canAssignRoles}
        onClose={() => setSelectedId(null)}
        onUpdated={() => void fetchCustomers()}
      />
    </div>
  )
}
