'use client'

import { useCallback, useEffect, useState } from 'react'
import { Download, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'

interface InquiryDoc {
  id: string
  name: string
  email: string
  phone?: string
  subject: string
  orderNumber?: string
  message: string
  status: 'open' | 'in_progress' | 'resolved'
  createdAt: string
}

interface SubscriberDoc {
  id: string
  email: string
  source?: string
  isSubscribed?: boolean
  createdAt: string
}

export function InquiriesClient({ canUpdate }: { canUpdate: boolean }) {
  const [tab, setTab] = useState<'inquiries' | 'subscribers'>('inquiries')
  const [inquiries, setInquiries] = useState<InquiryDoc[]>([])
  const [subscribers, setSubscribers] = useState<SubscriberDoc[]>([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0, subscriberCount: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (status !== 'all') params.set('status', status)
      params.set('page', String(page))
      params.set('limit', '25')

      const res = await fetch(`/api/admin/inquiries?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load inquiries.')
      }
      setInquiries((json.data?.inquiries ?? []) as InquiryDoc[])
      setSubscribers((json.data?.subscribers ?? []) as SubscriberDoc[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.inquiries?.length ?? 0),
        subscriberCount: Number(json.meta?.subscriberCount ?? json.data?.subscribers?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch inquiries.')
    } finally {
      setLoading(false)
    }
  }, [q, status, page])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchData()
    }, 150)
    return () => clearTimeout(timer)
  }, [fetchData])

  const updateStatus = async (id: string, nextStatus: InquiryDoc['status']) => {
    setSavingId(id)
    try {
      const res = await fetch('/api/admin/inquiries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Unable to update inquiry status.')
      }
      toast.success(`Inquiry marked ${nextStatus.replace('_', ' ')}`)
      void fetchData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.')
    } finally {
      setSavingId(null)
    }
  }

  const exportSubscribersCsv = () => {
    const header = 'email,source,subscribed,created_at'
    const rows = subscribers.map((s) =>
      [
        `"${s.email.replace(/"/g, '""')}"`,
        `"${String(s.source ?? 'homepage').replace(/"/g, '""')}"`,
        s.isSubscribed !== false ? 'true' : 'false',
        s.createdAt,
      ].join(','),
    )
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'nexastore-newsletter-subscribers.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Concierge & Subscriptions"
        title="Inquiries & Leads"
        description="Triage customer concierge messages and inspect verified newsletter subscribers."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-hairline bg-surface p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab('inquiries')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'inquiries' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
              }`}
            >
              Inquiries ({meta.totalDocs})
            </button>
            <button
              type="button"
              onClick={() => setTab('subscribers')}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                tab === 'subscribers' ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'
              }`}
            >
              Newsletter ({meta.subscriberCount})
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchData()} />}

      {tab === 'inquiries' && (
        <>
          <DataTableToolbar
            searchValue={q}
            onSearchChange={(val) => {
              setQ(val)
              setPage(1)
            }}
            searchPlaceholder="Search name, email, subject, order #..."
            onRefresh={() => void fetchData()}
            refreshing={loading}
            filters={
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(1)
                }}
                aria-label="Filter inquiries by status"
                className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            }
          />

          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {inquiries.length === 0 && !loading ? (
              <div className="p-6">
                <EmptyState
                  title="No contact inquiries"
                  description="Customer concierge messages submitted via /contact appear here."
                  icon={<Mail className="h-5 w-5" />}
                />
              </div>
            ) : (
              <div className="divide-y divide-hairline">
                {inquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          value={
                            inq.status === 'resolved'
                              ? 'approved'
                              : inq.status === 'in_progress'
                                ? 'processing'
                                : 'pending'
                          }
                          label={inq.status.replace('_', ' ')}
                        />
                        <span className="font-semibold text-ink">{inq.subject}</span>
                        {inq.orderNumber && (
                          <span className="rounded-full border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10px] text-bronze">
                            Order {inq.orderNumber}
                          </span>
                        )}
                      </div>
                      <p className="leading-relaxed text-ink">{inq.message}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {inq.name} · {inq.email}
                        {inq.phone ? ` · ${inq.phone}` : ''} ·{' '}
                        {new Date(inq.createdAt).toLocaleString('en-IN')}
                      </p>
                    </div>

                    {canUpdate && (
                      <div className="shrink-0">
                        <select
                          aria-label={`Update status for ${inq.subject}`}
                          disabled={savingId === inq.id}
                          value={inq.status}
                          onChange={(e) =>
                            void updateStatus(inq.id, e.target.value as InquiryDoc['status'])
                          }
                          className="h-9 rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink disabled:opacity-50"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                        </select>
                      </div>
                    )}
                  </div>
                ))}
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

      {tab === 'subscribers' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={exportSubscribersCsv}
              disabled={subscribers.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3.5 text-xs font-medium text-ink hover:bg-stone-soft disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {subscribers.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No newsletter subscribers yet"
                  description="Emails captured from the storefront dispatch form appear here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-stone-soft/50 font-mono text-[10px] text-muted uppercase">
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Subscribed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {subscribers.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono text-ink">{s.email}</td>
                        <td className="px-4 py-3 text-muted">{s.source || 'homepage'}</td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            value={s.isSubscribed !== false ? 'active' : 'inactive'}
                            label={s.isSubscribed !== false ? 'Subscribed' : 'Unsubscribed'}
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">
                          {new Date(s.createdAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
