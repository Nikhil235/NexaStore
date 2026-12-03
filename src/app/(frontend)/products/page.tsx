import { Suspense } from 'react'
import type { Metadata } from 'next'
import {
  getCachedActiveProducts,
  getCachedBrands,
  getCachedCategories,
} from '@/lib/commerce/cache'
import { CatalogExplorer } from '@/components/storefront/catalog-explorer'

export const metadata: Metadata = {
  title: 'Catalog — All Objects',
  description:
    'Explore studio audio, CNC keyboards, titanium wearables, 140W GaN chargers, and minimalist everyday carry in India.',
}

export default async function ProductsPage() {
  const [products, categories, brands] = await Promise.all([
    getCachedActiveProducts(),
    getCachedCategories(),
    getCachedBrands(),
  ])

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-6 border-b border-hairline pb-5 sm:mb-10 sm:pb-8">
        <p className="font-mono text-[11px] tracking-[0.2em] text-muted uppercase">
          NexaStore Catalog
        </p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl lg:text-5xl">All Curated Objects</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Every price includes Indian GST. Filter by studio brand, finish, INR budget, rating, or
          Cash on Delivery eligibility.
        </p>
      </div>

      <Suspense fallback={<div className="py-12 text-xs text-muted">Loading catalog filters…</div>}>
        <CatalogExplorer
          initialProducts={products}
          categories={categories}
          brands={brands}
        />
      </Suspense>
    </section>
  )
}
