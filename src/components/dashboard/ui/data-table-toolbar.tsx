'use client'

import React from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'

export function DataTableToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  filters,
  onRefresh,
  refreshing,
  rightActions,
}: {
  searchValue?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  filters?: React.ReactNode
  onRefresh?: () => void
  refreshing?: boolean
  rightActions?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2.5">
        {onSearchChange !== undefined && (
          <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px] sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 w-full rounded-xl border border-hairline bg-canvas pr-3 pl-9 text-sm text-ink placeholder:text-muted focus:border-bronze focus:outline-none"
            />
          </div>
        )}
        {filters}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {rightActions}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 text-xs font-medium text-ink transition hover:bg-stone-soft disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>
    </div>
  )
}

export function PaginationBar({
  page,
  totalPages,
  totalDocs,
  onPageChange,
}: {
  page: number
  totalPages: number
  totalDocs: number
  onPageChange: (nextPage: number) => void
}) {
  if (totalPages <= 1 && totalDocs <= 20) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-4 py-3 text-xs text-muted">
      <p className="font-mono tabular-nums">
        Page {page} of {Math.max(1, totalPages)} · {totalDocs} records
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-ink hover:bg-stone-soft disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(Math.max(1, totalPages), page + 1))}
          disabled={page >= totalPages}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 text-ink hover:bg-stone-soft disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
