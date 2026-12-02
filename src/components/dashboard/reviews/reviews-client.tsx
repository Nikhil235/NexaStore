'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Star, X } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/dashboard/ui/page-header'
import { DataTableToolbar, PaginationBar } from '@/components/dashboard/ui/data-table-toolbar'
import { StatusBadge } from '@/components/dashboard/ui/status-badge'
import { EmptyState, ErrorBanner } from '@/components/dashboard/ui/empty-state'

interface ReviewDoc {
  id: string
  product: string | { id: string; title?: string; slug?: string }
  authorName: string
  rating: number
  title: string
  body: string
  isVerifiedPurchase?: boolean
  status: 'pending' | 'approved' | 'rejected'
  createdAt: string
}

export function ReviewsClient() {
  const [reviews, setReviews] = useState<ReviewDoc[]>([])
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [meta, setMeta] = useState({ totalPages: 1, totalDocs: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const fetchReviews = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (status !== 'all') params.set('status', status)
      params.set('page', String(page))
      params.set('limit', '30')

      const res = await fetch(`/api/admin/reviews?${params.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to load reviews.')
      }
      setReviews((json.data?.reviews ?? []) as ReviewDoc[])
      setMeta({
        totalPages: Number(json.meta?.totalPages ?? 1),
        totalDocs: Number(json.meta?.totalDocs ?? json.data?.reviews?.length ?? 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch reviews.')
    } finally {
      setLoading(false)
    }
  }, [status, page])

  useEffect(() => {
    void fetchReviews()
  }, [fetchReviews])

  const moderate = async (id: string, nextStatus: 'approved' | 'rejected') => {
    setSavingId(id)
    try {
      const res = await fetch('/api/admin/reviews', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus }),
      })
      const json = await res.json()
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Moderation failed.')
      }
      toast.success(`Review ${nextStatus}`)
      void fetchReviews()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update review.')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Customer Feedback"
        title="Review Moderation"
        description="Approve verified customer reviews for public display on product pages or reject off-policy submissions."
      />

      <DataTableToolbar
        onRefresh={() => void fetchReviews()}
        refreshing={loading}
        filters={
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setStatus(s)
                  setPage(1)
                }}
                className={`h-8 rounded-xl px-3 text-xs font-medium capitalize transition ${
                  status === s
                    ? 'bg-ink text-canvas'
                    : 'border border-hairline bg-canvas text-muted hover:text-ink'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchReviews()} />}

      <div className="overflow-hidden rounded-2xl border border-hairline bg-surface">
        {reviews.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              title="No reviews in this queue"
              description="Submitted customer product reviews appear here for moderation."
            />
          </div>
        ) : (
          <div className="divide-y divide-hairline">
            {reviews.map((r) => {
              const prodTitle =
                typeof r.product === 'object' && r.product ? r.product.title : 'Product'
              return (
                <div
                  key={r.id}
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={r.status} />
                      <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink">
                        <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                        {r.rating}/5
                      </span>
                      {r.isVerifiedPurchase && (
                        <span className="rounded-full bg-sage/10 px-2 py-0.5 font-mono text-[10px] text-sage uppercase">
                          Verified Buyer
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-muted">{prodTitle}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-ink">{r.title}</h3>
                    <p className="text-xs leading-relaxed text-muted">{r.body}</p>
                    <p className="font-mono text-[11px] text-muted">
                      By {r.authorName} · {new Date(r.createdAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {r.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={savingId === r.id}
                        onClick={() => void moderate(r.id, 'approved')}
                        className="inline-flex h-8 items-center gap-1 rounded-xl border border-sage/30 bg-sage/10 px-3 text-xs font-medium text-sage hover:bg-sage/20 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </button>
                    )}
                    {r.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={savingId === r.id}
                        onClick={() => void moderate(r.id, 'rejected')}
                        className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    )}
                  </div>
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
    </div>
  )
}
