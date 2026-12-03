'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Search, X } from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'
import { formatINR } from '@/lib/commerce/pricing'

interface SearchResultPayload {
  products: Array<{
    id: string
    slug: string
    title: string
    basePrice: number
    categoryName: string
    inStock: boolean
    image: { url: string; alt: string } | null
  }>
  categories: Array<{ id: string; slug: string; name: string }>
}

export function SearchOverlay() {
  const { searchOpen, setSearchOpen } = useStorefront()
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [hasFetched, setHasFetched] = useState(false)
  const [results, setResults] = useState<SearchResultPayload>({ products: [], categories: [] })
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (!searchOpen) return
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 40)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      clearTimeout(focusTimer)
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [searchOpen, setSearchOpen])

  useEffect(() => {
    if (!searchOpen) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        })
        const json = await res.json()
        if (json.success) setResults(json.data)
      } catch {
        // Aborted or transient
      } finally {
        setHasFetched(true)
        setLoading(false)
      }
    }, 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, searchOpen])

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start justify-center bg-ink/50 px-3 pt-4 backdrop-blur-sm transition-opacity duration-150 ease-[var(--ease-out)] sm:px-4 sm:pt-24 ${
        searchOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none invisible opacity-0'
      }`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!searchOpen}
      aria-label="Search NexaStore"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className={`w-full max-w-2xl overflow-hidden rounded-2xl border border-hairline bg-surface shadow-2xl transition-[transform,opacity] duration-150 ease-[var(--ease-out)] ${
          searchOpen ? 'scale-100 opacity-100' : 'scale-[0.98] opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <form
          className="flex items-center gap-2.5 border-b border-hairline px-4 py-3 sm:gap-3 sm:px-5 sm:py-4"
          onSubmit={(e) => {
            e.preventDefault()
            setSearchOpen(false)
            router.push(`/products${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`)
          }}
        >
          <Search className="h-5 w-5 shrink-0 text-muted" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search headphones, mechanical keyboards, GaN chargers, titanium..."
            className="min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-muted focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="rounded-full p-1 text-muted hover:bg-stone-soft hover:text-ink"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </form>

        <div className="max-h-[75dvh] overflow-y-auto p-4 sm:max-h-[65vh] sm:p-5">
          {results.categories.length > 0 && (
            <div className="mb-5">
              <p className="mb-2 font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
                Categories
              </p>
              <div className="flex flex-wrap gap-2">
                {results.categories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/categories/${cat.slug}`}
                    onClick={() => setSearchOpen(false)}
                    className="rounded-full border border-hairline bg-stone-soft px-3 py-1 text-xs font-medium text-ink transition hover:border-ink"
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <p className="mb-3 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
            {loading || !hasFetched
              ? 'Searching catalog…'
              : query
                ? 'Matching Products'
                : 'Popular Products'}
          </p>

          {hasFetched && results.products.length === 0 && !loading ? (
            <div className="rounded-xl border border-dashed border-hairline p-8 text-center">
              <p className="text-sm font-medium text-ink">No matching items found for “{query}”.</p>
              <p className="mt-1 text-xs text-muted">
                Try searching by material or category — e.g., “titanium”, “keyboard”, “ANC”, or “GaN”.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              {results.products.map((prod) => (
                <Link
                  key={prod.id}
                  href={`/products/${prod.slug}`}
                  onClick={() => setSearchOpen(false)}
                  className="flex items-center gap-4 py-3 transition hover:bg-stone-soft/60"
                >
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-stone-soft">
                    {prod.image && (
                      <Image
                        src={prod.image.url}
                        alt={prod.image.alt}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{prod.title}</p>
                    <p className="text-xs text-muted">{prod.categoryName}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-medium text-ink">
                      {formatINR(prod.basePrice)}
                    </p>
                    <p className="text-[11px] text-sage">
                      {prod.inStock ? 'In Stock' : 'Out of Stock'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {query.trim() && (
            <div className="mt-4 flex justify-end border-t border-hairline pt-4">
              <Link
                href={`/products?q=${encodeURIComponent(query.trim())}`}
                onClick={() => setSearchOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-bronze hover:underline"
              >
                View all search results for “{query.trim()}”
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
