import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Receipt, ShieldCheck, Sparkles, Star, Truck } from 'lucide-react'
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
  const featuredCollections = collections.filter((c) => c.isFeatured).slice(0, 4)

  const ratedProducts = products.filter((p) => p.reviewCount > 0)
  const totalReviews = ratedProducts.reduce((acc, p) => acc + p.reviewCount, 0)
  const weightedRating =
    totalReviews > 0
      ? ratedProducts.reduce((acc, p) => acc + p.averageRating * p.reviewCount, 0) / totalReviews
      : 4.9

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
    <div className="pb-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />

      {/* Editorial Split Hero */}
      <section className="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-6 lg:px-8 lg:pt-12">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 font-mono text-[11px] font-medium text-ink shadow-2xs">
                <Star className="h-3.5 w-3.5 fill-bronze text-bronze" />
                {weightedRating.toFixed(1)}/5
                <span className="text-muted">
                  · Trusted across {totalReviews > 0 ? `${totalReviews}+` : 'Indian'} studio reviews
                </span>
              </span>
            </div>
            <p className="font-mono text-[11px] tracking-[0.22em] text-bronze uppercase">
              {home.heroEyebrow}
            </p>
            <h1 className="font-display text-5xl leading-[1.03] tracking-tight text-ink sm:text-6xl lg:text-[68px]">
              {home.heroHeadline}
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-muted sm:text-base">
              {home.heroSubheadline}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="#best-sellers"
                className="inline-flex items-center gap-2 rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-canvas transition hover:opacity-90"
              >
                Shop Best Sellers
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href={home.heroCtaHref || '/products'}
                className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-6 py-3.5 text-sm font-medium text-ink transition hover:border-ink"
              >
                Explore All {products.length} Objects
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-4 border-t border-hairline pt-6 text-xs">
              <div>
                <p className="font-mono text-sm font-semibold text-ink">19,000+</p>
                <p className="mt-0.5 text-muted">Indian Pincodes</p>
              </div>
              <div>
                <p className="font-mono text-sm font-semibold text-ink">GST Ready</p>
                <p className="mt-0.5 text-muted">B2B Input Credit</p>
              </div>
              <div>
                <p className="font-mono text-sm font-semibold text-ink">COD & UPI</p>
                <p className="mt-0.5 text-muted">Zero Card Storage</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="relative">
              <div className="relative aspect-[3/2] overflow-hidden rounded-3xl border border-hairline bg-stone-soft shadow-sm">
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
              <div className="mt-3 rounded-2xl border border-hairline bg-ink px-4 py-3 text-canvas shadow-sm sm:mt-0 sm:absolute sm:right-4 sm:bottom-4 sm:border-white/20 sm:bg-ink/85 sm:backdrop-blur-md">
                <p className="font-mono text-[10px] tracking-[0.16em] text-canvas/75 uppercase">
                  {settings.warehouseCity} Dispatch
                </p>
                <p className="mt-0.5 text-xs font-medium">
                  Same-day insured shipping on orders before 2 PM IST
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Categories Grid */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Shop by Discipline
            </p>
            <h2 className="mt-1 font-display text-3xl text-ink sm:text-4xl">
              {categories.length > 0 ? `${categories.length} Curated Worlds` : 'Curated Worlds'}
            </h2>
          </div>
          <Link
            href="/products"
            className="hidden items-center gap-1 text-xs font-medium text-ink hover:text-bronze sm:inline-flex"
          >
            View All {products.length} Objects <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={`/categories/${cat.slug}`}
              className="group relative overflow-hidden rounded-2xl border border-hairline bg-surface transition hover:border-ink/40"
            >
              <div className="relative aspect-[4/5] bg-stone-soft">
                {cat.image && (
                  <Image
                    src={cat.image.url}
                    alt={cat.image.alt}
                    fill
                    sizes="(max-width: 640px) 50vw, 20vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/15 to-transparent" />
                <div className="absolute inset-x-4 bottom-4 text-canvas">
                  <p className="font-display text-xl leading-tight">{cat.name}</p>
                  <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] tracking-wider uppercase opacity-85">
                    Explore <ArrowRight className="h-3 w-3" />
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Best Sellers (Highest Social Proof First) */}
      <section id="best-sellers" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Most Coveted
            </p>
            <h2 className="mt-1 font-display text-3xl text-ink sm:text-4xl">Best Sellers</h2>
          </div>
          <Link
            href="/products?sort=popularity"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-bronze"
          >
            Shop Best Sellers <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-x-3.5 gap-y-7 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
          {bestSellers.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Promotional Studio Banner */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 overflow-hidden rounded-3xl border border-hairline bg-stone-soft lg:grid-cols-12">
          <div className="flex flex-col justify-center space-y-5 p-8 sm:p-12 lg:col-span-6">
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              {home.promoEyebrow}
            </p>
            <h2 className="font-display text-4xl leading-tight text-ink sm:text-5xl">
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
          <div className="relative min-h-72 lg:col-span-6">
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
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Just Released
            </p>
            <h2 className="mt-1 font-display text-3xl text-ink sm:text-4xl">New Arrivals</h2>
          </div>
          <Link
            href="/products?sort=newest"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-bronze"
          >
            Browse New <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-x-3.5 gap-y-7 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
          {newArrivals.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Curated Collections */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8">
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
            Editorial Lookbooks
          </p>
          <h2 className="mt-1 font-display text-3xl text-ink sm:text-4xl">Featured Collections</h2>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {featuredCollections.map((col) => (
            <Link
              key={col.id}
              href={`/collections/${col.slug}`}
              className="group relative overflow-hidden rounded-3xl border border-hairline bg-surface"
            >
              <div className="relative aspect-[4/3] bg-stone-soft">
                {col.image && (
                  <Image
                    src={col.image.url}
                    alt={col.image.alt}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/20 to-transparent" />
                <div className="absolute inset-x-5 bottom-5 text-canvas">
                  <h3 className="font-display text-2xl lg:text-3xl">{col.name}</h3>
                  <p className="mt-1 line-clamp-2 max-w-md text-xs text-canvas/85">{col.tagline}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Verified Testimonials */}
      {home.testimonials.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Across India’s Studios
            </p>
            <h2 className="mt-1 font-display text-3xl text-ink sm:text-4xl">
              Trusted by Builders, Designers & Audiophiles
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {home.testimonials.map((t) => (
              <blockquote
                key={t.id}
                className="flex flex-col justify-between rounded-2xl border border-hairline bg-surface p-6"
              >
                <p className="text-sm leading-relaxed text-ink">“{t.quote}”</p>
                <footer className="mt-6 border-t border-hairline pt-4 text-xs">
                  <p className="font-semibold text-ink">{t.author}</p>
                  <p className="text-muted">
                    {t.role} · {t.city}
                  </p>
                  {t.verifiedProduct && (
                    <p className="mt-1 font-mono text-[10px] text-bronze uppercase">
                      Verified Owner · {t.verifiedProduct}
                    </p>
                  )}
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* India Commerce Assurance Strip */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 rounded-3xl border border-hairline bg-surface p-8 sm:grid-cols-3">
          <div className="flex gap-3">
            <Receipt className="h-5 w-5 shrink-0 text-bronze" />
            <div>
              <h3 className="text-sm font-semibold text-ink">Instant GST Tax Invoices</h3>
              <p className="mt-1 text-xs text-muted">
                Add your business GSTIN at checkout for compliant CGST/SGST or IGST tax credit.
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <Truck className="h-5 w-5 shrink-0 text-bronze" />
            <div>
              <h3 className="text-sm font-semibold text-ink">Pan-India COD & Air Express</h3>
              <p className="mt-1 text-xs text-muted">
                Delhivery & BlueDart coverage across 19,000+ pincodes with Cash on Delivery up to ₹25,000.
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-bronze" />
            <div>
              <h3 className="text-sm font-semibold text-ink">1-Year India Doorstep Warranty</h3>
              <p className="mt-1 text-xs text-muted">
                BIS-certified hardware backed directly by our Bengaluru engineering desk.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Newsletter */}
      <section className="mx-auto max-w-4xl px-4 pt-12 text-center sm:px-6 lg:px-8">
        <p className="font-mono text-[11px] tracking-[0.2em] text-muted uppercase">
          The Studio Dispatch
        </p>
        <h2 className="mt-2 font-display text-4xl text-ink sm:text-5xl">
          Early access to numbered hardware editions.
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-sm text-muted">
          Receive occasional notes on acoustic releases, desk hardware drops, and ₹500 off your
          first order.
        </p>
        <div className="mt-8">
          <NewsletterForm />
        </div>
      </section>
    </div>
  )
}
