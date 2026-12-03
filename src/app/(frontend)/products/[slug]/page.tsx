import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ChevronRight } from 'lucide-react'
import {
  getCachedActiveProducts,
  getCachedProductBySlug,
  getCachedStoreSettings,
  toProductCardItem,
} from '@/lib/commerce/cache'
import { ProductDetailClient } from '@/components/storefront/product-detail-client'
import { ProductCard } from '@/components/storefront/product-card'

export async function generateStaticParams() {
  const products = await getCachedActiveProducts()
  return products.map((p) => ({ slug: p.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const data = await getCachedProductBySlug(slug)
  if (!data) return { title: 'Product Not Found' }
  const { product } = data
  return {
    title: product.seoTitle || product.title,
    description: product.seoDescription || product.shortDescription,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.seoTitle || product.title,
      description: product.seoDescription || product.shortDescription,
      images: product.primaryImage ? [product.primaryImage.url] : undefined,
    },
  }
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const [data, settings] = await Promise.all([
    getCachedProductBySlug(slug),
    getCachedStoreSettings(),
  ])
  if (!data) notFound()

  const { product, reviews, related } = data
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://nexastore.in').replace(/\/$/, '')

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.shortDescription,
    sku: product.variants[0]?.sku,
    brand: { '@type': 'Brand', name: product.brand?.name || 'NexaStore' },
    image: product.primaryImage ? `${baseUrl}${product.primaryImage.url}` : undefined,
    offers: {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: product.basePrice,
      availability:
        product.totalStock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      url: `${baseUrl}/products/${product.slug}`,
    },
    ...(product.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: product.averageRating,
            reviewCount: product.reviewCount,
          },
        }
      : {}),
  }

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Catalog', item: `${baseUrl}/products` },
      ...(product.category
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: product.category.name,
              item: `${baseUrl}/categories/${product.category.slug}`,
            },
          ]
        : []),
      {
        '@type': 'ListItem',
        position: product.category ? 4 : 3,
        name: product.title,
        item: `${baseUrl}/products/${product.slug}`,
      },
    ],
  }

  return (
    <article className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted sm:mb-8">
        <Link href="/" className="hover:text-ink">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href="/products" className="hover:text-ink">
          Catalog
        </Link>
        {product.category && (
          <>
            <ChevronRight className="h-3.5 w-3.5" />
            <Link href={`/categories/${product.category.slug}`} className="hover:text-ink">
              {product.category.name}
            </Link>
          </>
        )}
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="max-w-[180px] truncate text-ink sm:max-w-none">{product.title}</span>
      </nav>

      <ProductDetailClient
        product={product}
        initialReviews={reviews}
        settings={settings}
        bundlePartner={(() => {
          const match = related.find((p) => p.totalStock > 0 && p.variants.some((v) => v.availableStock > 0))
          return match ? toProductCardItem(match) : null
        })()}
      />

      {related.length > 0 && (
        <section className="mt-14 border-t border-hairline pt-10 sm:mt-24 sm:pt-14">
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
            Complementary Pieces
          </p>
          <h2 className="mt-1 font-display text-3xl text-ink">You May Also Appreciate</h2>
          <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 max-[359px]:grid-cols-1 sm:mt-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={toProductCardItem(p)} />
            ))}
          </div>
        </section>
      )}
    </article>
  )
}
