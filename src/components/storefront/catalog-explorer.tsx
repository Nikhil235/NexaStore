'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import type {
  SerializedBrand,
  SerializedCategory,
  SerializedProduct,
} from '@/lib/commerce/cache'
import { filterAndSortProducts } from '@/lib/commerce/search'
import { ProductCard } from './product-card'
import { formatINR } from '@/lib/commerce/pricing'

interface CatalogExplorerProps {
  initialProducts: SerializedProduct[]
  categories: SerializedCategory[]
  brands: SerializedBrand[]
  lockedCategorySlug?: string
  lockedCollectionSlug?: string
}

export function CatalogExplorer({
  initialProducts,
  categories,
  brands,
  lockedCategorySlug,
  lockedCollectionSlug,
}: CatalogExplorerProps) {
  const searchParams = useSearchParams()
  const router = useRouter()

  const [q, setQ] = useState(searchParams.get('q') ?? '')
  const [category, setCategory] = useState(
    lockedCategorySlug ?? searchParams.get('category') ?? '',
  )
  const [brand, setBrand] = useState(searchParams.get('brand') ?? '')
  const [color, setColor] = useState(searchParams.get('color') ?? '')
  const [maxPrice, setMaxPrice] = useState<number>(
    Number(searchParams.get('maxPrice')) || 40000,
  )
  const [minRating, setMinRating] = useState<number>(Number(searchParams.get('minRating')) || 0)
  const [inStockOnly, setInStockOnly] = useState(searchParams.get('inStock') === 'true')
  const [codOnly, setCodOnly] = useState(searchParams.get('codOnly') === 'true')
  const [sort, setSort] = useState<string>(searchParams.get('sort') ?? 'popularity')
  const [page, setPage] = useState<number>(Number(searchParams.get('page')) || 1)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const initialFiltered = useMemo(
    () =>
      filterAndSortProducts(initialProducts, {
        q: q.trim() || undefined,
        category: lockedCategorySlug || category || undefined,
        collection: lockedCollectionSlug || undefined,
        brand: brand || undefined,
        color: color || undefined,
        maxPrice: maxPrice < 40000 ? maxPrice : undefined,
        minRating: minRating > 0 ? minRating : undefined,
        inStock: inStockOnly,
        codOnly,
        sort:
          (sort as 'newest' | 'price_asc' | 'price_desc' | 'popularity' | 'rating') ||
          'popularity',
        page,
        limit: 12,
      }),
    // Only hydrate initial SSR slice once on mount; subsequent filter changes fetch /api/products.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const [products, setProducts] = useState<SerializedProduct[]>(initialFiltered.items)
  const [total, setTotal] = useState<number>(initialFiltered.meta.total)
  const [totalPages, setTotalPages] = useState<number>(initialFiltered.meta.totalPages)
  const [loading, setLoading] = useState(false)
  const didMountRef = useRef(false)

  useEffect(() => {
    if (!mobileFiltersOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileFiltersOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileFiltersOpen])

  // Sync incoming ?q= from header search navigation
  useEffect(() => {
    const nextQ = searchParams.get('q') ?? ''
    if (nextQ !== q) {
      setQ(nextQ)
      setPage(1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const availableColors = useMemo(() => {
    const set = new Map<string, string>()
    for (const p of initialProducts) {
      for (const v of p.variants) {
        if (v.optionColor) set.set(v.optionColor, v.colorHex || '#1c1b1a')
      }
    }
    return Array.from(set.entries()).slice(0, 10)
  }, [initialProducts])

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      if (initialProducts.length > 0) return
    }

    const controller = new AbortController()
    const params = new URLSearchParams()
    if (q.trim()) params.set('q', q.trim())
    if (lockedCategorySlug || category) params.set('category', lockedCategorySlug || category)
    if (lockedCollectionSlug) params.set('collection', lockedCollectionSlug)
    if (brand) params.set('brand', brand)
    if (color) params.set('color', color)
    if (maxPrice < 40000) params.set('maxPrice', String(maxPrice))
    if (minRating > 0) params.set('minRating', String(minRating))
    if (inStockOnly) params.set('inStock', 'true')
    if (codOnly) params.set('codOnly', 'true')
    if (sort) params.set('sort', sort)
    params.set('page', String(page))
    params.set('limit', '12')

    const run = async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/products?${params.toString()}`, {
          signal: controller.signal,
        })
        const json = await res.json()
        if (json.success) {
          setProducts(json.data.products)
          setTotal(json.meta?.total ?? json.data.products.length)
          setTotalPages(json.meta?.totalPages ?? 1)
        }
      } catch {
        // Aborted
      } finally {
        setLoading(false)
      }
    }
    void run()
    return () => controller.abort()
  }, [q, category, brand, color, maxPrice, minRating, inStockOnly, codOnly, sort, page, lockedCategorySlug, lockedCollectionSlug, initialProducts.length])

  const resetFilters = () => {
    setQ('')
    if (!lockedCategorySlug) setCategory('')
    setBrand('')
    setColor('')
    setMaxPrice(40000)
    setMinRating(0)
    setInStockOnly(false)
    setCodOnly(false)
    setSort('popularity')
    setPage(1)
    if (!lockedCategorySlug && !lockedCollectionSlug) {
      router.replace('/products')
    }
  }

  const hasActiveFilters = Boolean(
    q.trim() ||
      (!lockedCategorySlug && category) ||
      brand ||
      color ||
      maxPrice < 40000 ||
      minRating > 0 ||
      inStockOnly ||
      codOnly,
  )

  const filterPanel = (
    <div className="space-y-7">
      <div>
        <label className="block font-mono text-[11px] tracking-[0.16em] text-muted uppercase">
          Search
        </label>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="Filter by keyword or SKU..."
            className="w-full rounded-xl border border-hairline bg-surface py-2 pr-3 pl-9 text-base text-ink placeholder:text-muted focus:border-ink focus:outline-none sm:text-xs"
          />
        </div>
      </div>

      {!lockedCategorySlug && (
        <div>
          <p className="font-mono text-[11px] tracking-[0.16em] text-muted uppercase">Category</p>
          <div className="mt-2.5 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setCategory('')
                setPage(1)
              }}
              className={`block w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                category === '' ? 'bg-ink font-medium text-canvas' : 'text-muted hover:bg-stone-soft hover:text-ink'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.slug)
                  setPage(1)
                }}
                className={`block w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                  category === cat.slug
                    ? 'bg-ink font-medium text-canvas'
                    : 'text-muted hover:bg-stone-soft hover:text-ink'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">Brand</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {brands.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setBrand(brand === b.slug ? '' : b.slug)
                setPage(1)
              }}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                brand === b.slug
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-hairline bg-surface text-muted hover:border-ink hover:text-ink'
              }`}
            >
              {b.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <p className="font-mono text-[11px] tracking-[0.16em] text-muted uppercase">Max Price</p>
          <span className="font-mono text-xs font-medium text-ink">{formatINR(maxPrice)}</span>
        </div>
        <input
          type="range"
          min={2000}
          max={40000}
          step={1000}
          value={maxPrice}
          aria-label="Maximum price"
          onChange={(e) => {
            setMaxPrice(Number(e.target.value))
            setPage(1)
          }}
          className="mt-2 w-full accent-bronze"
        />
        <div className="flex justify-between font-mono text-[10px] text-muted">
          <span>₹2,000</span>
          <span>₹40,000</span>
        </div>
      </div>

      {availableColors.length > 0 && (
        <div>
          <p className="font-mono text-[11px] tracking-[0.16em] text-muted uppercase">Finish</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {availableColors.map(([name, hex]) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setColor(color === name ? '' : name)
                  setPage(1)
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition ${
                  color === name
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-hairline bg-surface text-muted hover:border-ink'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-hairline"
                  style={{ backgroundColor: hex }}
                />
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="font-mono text-[11px] tracking-[0.16em] text-muted uppercase">
          Customer Rating
        </p>
        <div className="mt-2 flex gap-2">
          {[0, 4, 4.5].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setMinRating(r)
                setPage(1)
              }}
              className={`rounded-full border px-3 py-1 font-mono text-xs transition ${
                minRating === r
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-hairline bg-surface text-muted hover:border-ink'
              }`}
            >
              {r === 0 ? 'All' : `${r}★+`}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-hairline pt-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked)
              setPage(1)
            }}
            className="h-4 w-4 rounded border-hairline accent-ink"
          />
          In Stock Ready to Ship
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink">
          <input
            type="checkbox"
            checked={codOnly}
            onChange={(e) => {
              setCodOnly(e.target.checked)
              setPage(1)
            }}
            className="h-4 w-4 rounded border-hairline accent-ink"
          />
          Cash on Delivery (COD) Eligible
        </label>
      </div>

      {hasActiveFilters && (
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-hairline py-2 text-xs font-medium text-ink transition hover:bg-stone-soft"
        >
          <X className="h-3.5 w-3.5" />
          Reset Filters
        </button>
      )}
    </div>
  )

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      <aside className="hidden lg:col-span-3 lg:block">
        <div className="sticky top-24 rounded-2xl border border-hairline bg-surface/60 p-6">
          {filterPanel}
        </div>
      </aside>

      <div className="lg:col-span-9">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline pb-4 sm:mb-6 sm:gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
            </button>
            <p className="font-mono text-xs text-muted">
              {loading ? 'Updating catalog…' : `${total} product${total === 1 ? '' : 's'}`}
            </p>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <label htmlFor="plp-sort" className="sr-only text-xs text-muted sm:not-sr-only">
              Sort by
            </label>
            <select
              id="plp-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value)
                setPage(1)
              }}
              className="max-w-full min-w-0 rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-xs font-medium text-ink focus:border-ink focus:outline-none"
            >
              <option value="popularity">Most Popular</option>
              <option value="newest">Newest Arrivals</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="rating">Highest Rated</option>
            </select>
          </div>
        </div>

        {mobileFiltersOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Filter catalog"
          >
            <div
              className="fixed inset-0 bg-ink/50 backdrop-blur-xs"
              onClick={() => setMobileFiltersOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-dvh w-full max-w-sm flex-col border-r border-hairline bg-canvas shadow-2xl">
              <div className="flex items-center justify-between border-b border-hairline px-4 py-3.5">
                <span className="font-mono text-xs font-semibold tracking-wider text-ink uppercase">
                  Filters
                </span>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-muted hover:text-ink"
                  aria-label="Close filters"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-5">{filterPanel}</div>
              <div className="flex items-center gap-2.5 border-t border-hairline bg-surface px-4 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      resetFilters()
                      setMobileFiltersOpen(false)
                    }}
                    className="rounded-full border border-hairline px-4 py-2.5 text-xs font-medium text-ink"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="flex-1 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-canvas"
                >
                  Show {total} Product{total === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          </div>
        )}

        {hasActiveFilters && (
          <div className="mb-5 flex flex-wrap items-center gap-2 text-xs">
            {q.trim() && (
              <button
                type="button"
                onClick={() => {
                  setQ('')
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>Search: &ldquo;{q.trim()}&rdquo;</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {!lockedCategorySlug && category && (
              <button
                type="button"
                onClick={() => {
                  setCategory('')
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>
                  Category: {categories.find((c) => c.slug === category)?.name ?? category}
                </span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {brand && (
              <button
                type="button"
                onClick={() => {
                  setBrand('')
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>Brand: {brands.find((b) => b.slug === brand)?.name ?? brand}</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {color && (
              <button
                type="button"
                onClick={() => {
                  setColor('')
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>Finish: {color}</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {maxPrice < 40000 && (
              <button
                type="button"
                onClick={() => {
                  setMaxPrice(40000)
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>Up to {formatINR(maxPrice)}</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {minRating > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMinRating(0)
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>{minRating}★ &amp; up</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {inStockOnly && (
              <button
                type="button"
                onClick={() => {
                  setInStockOnly(false)
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>In Stock</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            {codOnly && (
              <button
                type="button"
                onClick={() => {
                  setCodOnly(false)
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-ink hover:border-ink"
              >
                <span>COD Eligible</span>
                <X className="h-3 w-3 text-muted" />
              </button>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="px-1.5 text-[11px] font-medium text-bronze underline hover:text-ink"
            >
              Clear all
            </button>
          </div>
        )}

        {products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-hairline bg-surface/60 px-6 py-16 text-center">
            <p className="font-display text-3xl text-ink">No matching products</p>
            <p className="mt-2 text-xs text-muted">
              Adjust your price range, brand filter, or search term to see available products.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-6 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-canvas"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <>
            <div
              aria-busy={loading}
              className={`grid grid-cols-2 gap-x-3 gap-y-6 transition-opacity duration-150 max-[359px]:grid-cols-1 sm:gap-x-6 sm:gap-y-10 xl:grid-cols-3 ${
                loading ? 'pointer-events-none opacity-55' : 'opacity-100'
              }`}
            >
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-12 flex items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-full border border-hairline px-4 py-2 text-xs font-medium text-ink disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="px-3 font-mono text-xs text-muted">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-full border border-hairline px-4 py-2 text-xs font-medium text-ink disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
