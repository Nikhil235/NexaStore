import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getCachedActiveProducts,
  getCachedBrands,
  getCachedCategories,
  getCachedCategoryBySlug,
} from '@/lib/commerce/cache'
import { CatalogExplorer } from '@/components/storefront/catalog-explorer'

export async function generateStaticParams() {
  const categories = await getCachedCategories()
  return categories.map((c) => ({ slug: c.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const category = await getCachedCategoryBySlug(slug)
  if (!category) return { title: 'Category Not Found' }
  return {
    title: category.seoTitle || category.name,
    description: category.seoDescription || category.description,
    alternates: { canonical: `/categories/${category.slug}` },
  }
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const [category, allProducts, categories, brands] = await Promise.all([
    getCachedCategoryBySlug(slug),
    getCachedActiveProducts(),
    getCachedCategories(),
    getCachedBrands(),
  ])
  if (!category) notFound()

  const categoryProducts = allProducts.filter((p) => p.category?.slug === category.slug)

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-6 border-b border-hairline pb-5 sm:mb-10 sm:pb-8">
        <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">Category</p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl lg:text-5xl">{category.name}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">{category.description}</p>
      </div>
      <Suspense fallback={<div className="py-12 text-xs text-muted">Loading products…</div>}>
        <CatalogExplorer
          initialProducts={categoryProducts}
          categories={categories}
          brands={brands}
          lockedCategorySlug={category.slug}
        />
      </Suspense>
    </section>
  )
}
