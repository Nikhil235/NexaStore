import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

export default function NotFound() {
  return (
    <section className="mx-auto flex min-h-[65vh] max-w-2xl flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-mono text-xs tracking-[0.2em] text-muted uppercase">Error 404</p>
      <h1 className="mt-4 font-display text-5xl tracking-tight text-ink sm:text-6xl">
        This page could not be located.
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
        The object or editorial collection you are looking for may have moved or sold out.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        <Link
          href="/products"
          className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition hover:opacity-90"
        >
          Browse Catalog
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/"
          className="rounded-full border border-hairline px-6 py-3 text-sm font-medium text-ink transition hover:bg-stone-soft"
        >
          Return Home
        </Link>
      </div>
    </section>
  )
}
