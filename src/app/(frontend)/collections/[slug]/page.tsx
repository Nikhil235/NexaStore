import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getCachedActiveProducts,
  getCachedBrands,
  getCachedCategories,
  getCachedCollectionBySlug,
  getCachedCollections,
} from '@/lib/commerce/cache'
import { CatalogExplorer } from '@/components/storefront/catalog-explorer'

export async function generateStaticParams() {
  const collections = await getCachedCollections()
  return collections.map((c) => ({ slug: c.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const col = await getCachedCollectionBySlug(slug)
  if (!col) return { title: 'Collection Not Found' }
  return {
    title: col.seoTitle || col.name,
    description: col.seoDescription || col.description,
    alternates: { canonical: `/collections/${col.slug}` },
  }
}

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const [collection, allProducts, categories, brands] = await Promise.all([
    getCachedCollectionBySlug(slug),
    getCachedActiveProducts(),
    getCachedCategories(),
    getCachedBrands(),
  ])
  if (!collection) notFound()

  const colProducts = allProducts.filter((p) =>
    p.collections.some((c) => c.slug === collection.slug),
  )

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-6 border-b border-hairline pb-5 sm:mb-10 sm:pb-8">
        <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">
          Curated Collection
        </p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl lg:text-5xl">{collection.name}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">{collection.description}</p>
      </div>
      <Suspense fallback={<div className="py-12 text-xs text-muted">Loading objects…</div>}>
        <CatalogExplorer
          initialProducts={colProducts}
          categories={categories}
          brands={brands}
          lockedCollectionSlug={collection.slug}
        />
      </Suspense>
    </section>
  )
}
