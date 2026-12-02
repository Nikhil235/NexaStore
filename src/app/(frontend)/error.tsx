'use client'

import { useEffect } from 'react'
import Link from 'next/link'

export default function StorefrontError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Storefront render error:', error)
  }, [error])

  return (
    <section className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-mono text-xs tracking-[0.2em] text-bronze uppercase">Unexpected Error</p>
      <h1 className="mt-3 font-display text-4xl text-ink">Something interrupted your visit.</h1>
      <p className="mt-3 text-sm text-muted">
        Our team has been notified. You can retry loading this view or return to the storefront.
      </p>
      <div className="mt-8 flex items-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full bg-ink px-6 py-2.5 text-sm font-medium text-canvas transition hover:opacity-90"
        >
          Try Again
        </button>
        <Link
          href="/"
          className="rounded-full border border-hairline px-6 py-2.5 text-sm font-medium text-ink transition hover:bg-stone-soft"
        >
          Back to Home
        </Link>
      </div>
    </section>
  )
}
