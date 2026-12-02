import React from 'react'
import { AlertCircle, Inbox } from 'lucide-react'

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description: string
  action?: React.ReactNode
  icon?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-hairline bg-surface/60 px-6 py-12 text-center">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-canvas text-muted">
        {icon ?? <Inbox className="h-5 w-5" />}
      </span>
      <h3 className="mt-3 font-display text-xl text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-rose-500/30 bg-canvas px-3 py-1 font-medium text-rose-700 hover:bg-stone-soft dark:text-rose-300"
        >
          Retry
        </button>
      )}
    </div>
  )
}
