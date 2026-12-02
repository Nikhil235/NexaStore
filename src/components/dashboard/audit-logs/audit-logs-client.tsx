'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'

interface AuditLogDoc {
  id: string
  actorEmail: string
  actorRole: string
  action: string
  entityType: string
  entityId: string
  summary: string
  before?: unknown
  after?: unknown
  createdAt: string
}

interface WebhookEventDoc {
  id: string
  provider: string
  eventId: string
  type?: string
  eventType?: string
  orderNumber?: string
  status: string
  errorMessage?: string
  error?: string
  processedAt?: string
  receivedAt?: string
  createdAt: string
}

export function AuditLogsClient() {
  const [tab, setTab] = useState<'audit' | 'webhooks'>('audit')
  const [auditLogs, setAuditLogs] = useState<AuditLogDoc[]>([])
  const [webhookEvents, setWebhookEvents] = useState<WebhookEventDoc[]>([])
  const [q, setQ] = useState('')
  const [entityType, setEntityType] = useState('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (entityType !== 'all') params.set('entityType', entityType)
      params.set('page', String(page))
      params.set('limit', '40')

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load audit logs.')
      }
      setAuditLogs((json.data?.auditLogs ?? []) as AuditLogDoc[])
      setWebhookEvents((json.data?.webhookEvents ?? []) as WebhookEventDoc[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.auditLogs?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch audit trail.')
    } finally {
      setLoading(false)
    }
  }, [q, entityType, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchLogs()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchLogs])

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Security & Observability"
        title="Audit Trail & Webhooks"
        description="Immutable operator mutation logs with before/after diffs alongside verified payment webhook deliveries."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-hairline bg-surface p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'audit' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
              }`}
            >
              Audit Logs ({meta.totalDocs})
            </button>
            <button
              type="button"
              onClick={() => setTab('webhooks')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'webhooks' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
              }`}
            >
              Webhook Events ({webhookEvents.length})
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchLogs()} />}

      {tab === 'audit' && (
        <>
          <DataTableToolbar
            searchValue={q}
            onSearchChange={(val) => {
              setQ(val)
              setPage(1)
            }}
            searchPlaceholder="Search actor email, action, entity ID, summary..."
            onRefresh={() => void fetchLogs()}
            refreshing={loading}
            filters={
              <select
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value)
                  setPage(1)
                }}
                className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
              >
                <option value="all">All Entities</option>
                <option value="orders">Orders</option>
                <option value="products">Products</option>
                <option value="product-variants">Variants / Stock</option>
                <option value="users">Users / Roles</option>
                <option value="coupons">Coupons</option>
                <option value="reviews">Reviews</option>
                <option value="pages">Pages</option>
                <option value="media">Media</option>
                <option value="globals">Globals</option>
              </select>
            }
          />

          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {auditLogs.length === 0 && !loading ? (
              <div className="p-6">
                <EmptyState
                  title="No audit events matched"
                  description="Admin mutations are automatically logged here."
                />
              </div>
            ) : (
              <div className="divide-y divide-hairline">
                {auditLogs.map((log) => {
                  const expanded = expandedId === log.id
                  const hasDiff = log.before !== undefined || log.after !== undefined
                  return (
                    <div key={log.id} className="p-4 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                              {log.action}
                            </span>
                            <StatusBadge value={log.actorRole} />
                            <span className="font-mono text-[11px] text-muted">
                              {log.actorEmail}
                            </span>
                            <span className="font-mono text-[11px] text-bronze">
                              {log.entityType}:{log.entityId}
                            </span>
                          </div>
                          <p className="text-ink">{log.summary}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-muted">
                            {new Date(log.createdAt).toLocaleString('en-IN')}
                          </span>
                          {hasDiff && (
                            <button
                              type="button"
                              onClick={() => setExpandedId(expanded ? null : log.id)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2 text-[11px] text-ink"
                            >
                              {expanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              Diff
                            </button>
                          )}
                        </div>
                      </div>

                      {expanded && hasDiff && (
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {log.before !== undefined && (
                            <div className="rounded-xl border border-hairline bg-canvas p-3">
                              <p className="mb-1 font-mono text-[10px] text-muted uppercase">
                                Before
                              </p>
                              <pre className="overflow-x-auto font-mono text-[11px] text-ink">
                                {JSON.stringify(log.before, null, 2)}
                              </pre>
                            </div>
                          )}
                          {log.after !== undefined && (
                            <div className="rounded-xl border border-hairline bg-canvas p-3">
                              <p className="mb-1 font-mono text-[10px] text-muted uppercase">
                                After
                              </p>
                              <pre className="overflow-x-auto font-mono text-[11px] text-ink">
                                {JSON.stringify(log.after, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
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

      {tab === 'webhooks' && (
        <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
          {webhookEvents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No webhook deliveries recorded"
                description="Signed Razorpay webhook events appear here once processed."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                    <th className="px-4 py-3">Provider / Event</th>
                    <th className="px-4 py-3">Event ID</th>
                    <th className="px-4 py-3">Order #</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {webhookEvents.map((w) => {
                    const errText = w.errorMessage || w.error
                    return (
                      <tr key={w.id}>
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold text-ink uppercase">{w.provider}</p>
                          <p className="font-mono text-[11px] text-muted">{w.type || w.eventType}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">{w.eventId}</td>
                        <td className="px-4 py-3 font-mono text-ink">{w.orderNumber || '—'}</td>
                        <td className="px-4 py-3">
                          <StatusBadge value={w.status} />
                          {errText && (
                            <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                              {errText}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">
                          {new Date(w.processedAt || w.receivedAt || w.createdAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
