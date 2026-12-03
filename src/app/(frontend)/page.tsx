import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import {
  getCachedActiveProducts,
  getCachedCategories,
  getCachedCollections,
  getCachedHomeContent,
  getCachedStoreSettings,
  toProductCardItem,
} from '@/lib/commerce/cache'
import { ProductCard } from '@/components/storefront/product-card'
import { NewsletterForm } from '@/components/storefront/newsletter-form'
import { PromoCopyChip } from '@/components/storefront/promo-copy-chip'
import { formatINR } from '@/lib/commerce/pricing'

export default async function HomePage() {
  const [home, settings, categories, collections, products] = await Promise.all([
    getCachedHomeContent(),
    getCachedStoreSettings(),
    getCachedCategories(),
    getCachedCollections(),
    getCachedActiveProducts(),
  ])

  const newArrivals = products.filter((p) => p.isNewArrival).slice(0, 4).map(toProductCardItem)
  const bestSellers = products.filter((p) => p.isBestSeller).slice(0, 4).map(toProductCardItem)
  const featuredCollections = collections.filter((c) => c.isFeatured).slice(0, 3)

  const orgJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: settings.storeName,
    url: process.env.NEXT_PUBLIC_SITE_URL || 'https://nexastore.in',
    email: settings.supportEmail,
    telephone: settings.supportPhone,
    address: {
      '@type': 'PostalAddress',
      streetAddress: settings.warehouseAddress,
      addressLocality: settings.warehouseCity,
      addressRegion: settings.warehouseState,
      addressCountry: 'IN',
    },
  }

  return (
    <div className="pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />

      {/* Focused Split Hero */}
      <section className="mx-auto max-w-7xl px-4 pt-6 pb-12 sm:px-6 sm:pt-10 sm:pb-16 lg:px-8 lg:pt-12">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-5 lg:col-span-5">
            <p className="font-mono text-[11px] tracking-[0.12em] text-bronze uppercase">
              {home.heroEyebrow}
            </p>
            <h1 className="font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              {home.heroHeadline}
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-muted sm:text-base">
              {home.heroSubheadline}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href={home.heroCtaHref || '/products'}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-canvas transition hover:opacity-90 sm:w-auto"
              >
                {home.heroCtaLabel || 'Shop All Products'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={home.heroSecondaryCtaHref || '/categories/audio-acoustics'}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-ink transition hover:text-bronze"
              >
                {home.heroSecondaryCtaLabel || 'Browse Audio'}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <p className="border-t border-hairline pt-4 text-xs text-muted">
              Free insured shipping over {formatINR(settings.freeShippingThreshold)} · 14-day returns · COD up to {formatINR(settings.codMaxOrder)} · B2B GST invoices
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="relative aspect-[3/2] overflow-hidden rounded-2xl border border-hairline bg-stone-soft">
              {home.heroImage && (
                <Image
                  src={home.heroImage.url}
                  alt={home.heroImage.alt}
                  fill
                  priority
                  fetchPriority="high"
                  sizes="(max-width: 1024px) 100vw, 58vw"
                  className="object-cover"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Shop by Category */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              Categories
            </p>
            <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">
              Shop by category
            </h2>
          </div>
          <Link
            href="/products"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink hover:text-bronze"
          >
            View all ({products.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:mt-8 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {categories.map((cat, idx) => {
            const isOddLast = categories.length % 2 === 1 && idx === categories.length - 1
            return (
              <Link
                key={cat.id}
                href={`/categories/${cat.slug}`}
                className={`group flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface transition hover:border-ink/40 ${
                  isOddLast ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <div
                  className={`relative bg-stone-soft ${
                    isOddLast ? 'aspect-[16/9] sm:aspect-[4/5]' : 'aspect-[4/5]'
                  }`}
                >
                  {cat.image && (
                    <Image
                      src={cat.image.url}
                      alt={cat.image.alt}
                      fill
                      sizes="(max-width: 640px) 50vw, 20vw"
                      className="object-cover transition duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                  <p className="truncate text-sm font-medium text-ink">{cat.name}</p>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted transition group-hover:text-ink" />
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      {/* Best Sellers */}
      <section id="best-sellers" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              Most popular
            </p>
            <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">Customer favorites</h2>
          </div>
          <Link
            href="/products?sort=popularity"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink hover:text-bronze"
          >
            Shop best sellers <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 max-[359px]:grid-cols-1 sm:mt-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
          {bestSellers.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* First-Order Offer Banner */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-hairline bg-stone-soft lg:grid-cols-12">
          <div className="flex flex-col justify-center space-y-4 p-5 sm:space-y-5 sm:p-10 lg:col-span-6 lg:p-12">
            <p className="font-mono text-[11px] tracking-[0.12em] text-bronze uppercase">
              {home.promoEyebrow}
            </p>
            <h2 className="font-display text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl">
              {home.promoTitle}
            </h2>
            <p className="text-sm leading-relaxed text-muted">{home.promoBody}</p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href={home.promoCtaHref}
                className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-xs font-medium text-canvas transition hover:opacity-90"
              >
                {home.promoCtaLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {home.promoCodeHighlight && <PromoCopyChip code={home.promoCodeHighlight} />}
            </div>
          </div>
          <div className="relative min-h-56 sm:min-h-72 lg:col-span-6">
            {home.promoImage && (
              <Image
                src={home.promoImage.url}
                alt={home.promoImage.alt}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            )}
          </div>
        </div>
      </section>

      {/* New Arrivals */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              Recently added
            </p>
            <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">New arrivals</h2>
          </div>
          <Link
            href="/products?sort=newest"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink hover:text-bronze"
          >
            Browse new <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 max-[359px]:grid-cols-1 sm:mt-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
          {newArrivals.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Shop by Setup */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-6 sm:mb-8">
          <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            Setups
          </p>
          <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">Shop by setup</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 md:grid-cols-3">
          {featuredCollections.map((col) => (
            <Link
              key={col.id}
              href={`/collections/${col.slug}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface transition hover:border-ink/40"
            >
              <div className="relative aspect-[4/3] bg-stone-soft">
                {col.image && (
                  <Image
                    src={col.image.url}
                    alt={col.image.alt}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover transition duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                  />
                )}
              </div>
              <div className="p-4 sm:p-5">
                <h3 className="font-display text-xl text-ink sm:text-2xl">{col.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-muted">{col.tagline}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Newsletter */}
      <section className="mx-auto max-w-4xl px-4 pt-10 text-center sm:px-6 sm:pt-12 lg:px-8">
        <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
          Updates
        </p>
        <h2 className="mt-2 font-display text-3xl text-ink sm:text-4xl">
          Restock alerts and new releases.
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-sm text-muted">
          Get notified when hardware drops or restocks—plus ₹500 off your first order.
        </p>
        <div className="mt-8">
          <NewsletterForm />
        </div>
      </section>
    </div>
  )
}
