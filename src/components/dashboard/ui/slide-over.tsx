'use client'

import React, { useEffect } from 'react'
import { X } from 'lucide-react'

export function SlideOver({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-3xl',
  headerActions,
  footer,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  widthClass?: string
  headerActions?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 flex h-dvh w-full flex-col border-l border-hairline bg-canvas shadow-2xl ${widthClass}`}
      >
        <div className="no-print flex items-start justify-between gap-4 border-b border-hairline bg-surface px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-2xl text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-canvas text-muted hover:bg-stone-soft hover:text-ink"
              aria-label="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>

        {footer && (
          <div className="no-print border-t border-hairline bg-surface px-4 py-3.5 sm:px-6 sm:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
