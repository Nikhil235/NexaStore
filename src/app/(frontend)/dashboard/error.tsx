'use client'

import Link from 'next/link'
import { AlertTriangle, RotateCcw } from 'lucide-react'

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-hairline bg-surface p-8 text-center">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <p className="mt-4 font-mono text-[10px] tracking-[0.2em] text-muted uppercase">
        Operations Error
      </p>
      <h2 className="mt-1 font-display text-3xl text-ink">Unable to load dashboard view</h2>
      <p className="mt-2 text-sm text-muted">
        {error?.message || 'An unexpected server error occurred while loading operations data.'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Try Again
        </button>
        <Link
          href="/dashboard"
          className="inline-flex h-9 items-center rounded-xl border border-hairline bg-canvas px-4 text-xs font-medium text-ink hover:bg-stone-soft"
        >
          Return to Overview
        </Link>
      </div>
    </div>
  )
}
