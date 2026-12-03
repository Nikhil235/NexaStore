'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Heart, Plus, Star } from 'lucide-react'
import type { ProductCardItem } from '@/lib/commerce/cache'
import { formatINR } from '@/lib/commerce/pricing'
import { useStorefront } from '@/components/providers/storefront-provider'

export function ProductCard({ product }: { product: ProductCardItem }) {
  const { user, addToCart, toggleWishlist } = useStorefront()
  const wishlisted = Boolean(user?.wishlistIds?.includes(product.id))
  const defaultVariant =
    product.variants.find((v) => v.availableStock > 0) ?? product.variants[0]
  const [selectedVariantId, setSelectedVariantId] = useState(defaultVariant?.id ?? '')
  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? defaultVariant
  const activePrice = activeVariant?.price ?? product.basePrice
  const activeCompareAt = activeVariant?.compareAtPrice ?? product.compareAtPrice
  const hasDiscount = Boolean(activeCompareAt && activeCompareAt > activePrice)
  const discountRupees = hasDiscount ? Math.round(activeCompareAt! - activePrice) : 0
  const discountPct = hasDiscount
    ? Math.round(((activeCompareAt! - activePrice) / activeCompareAt!) * 100)
    : 0
  const variantOut = activeVariant ? activeVariant.availableStock <= 0 : product.totalStock <= 0

  return (
    <article className="group flex flex-col">
      <div className="relative aspect-square overflow-hidden rounded-2xl border border-hairline/80 bg-stone-soft">
        <Link href={`/products/${product.slug}`} className="block h-full w-full">
          {product.primaryImage ? (
            <Image
              src={product.primaryImage.url}
              alt={product.primaryImage.alt}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 25vw"
              className="product-card-img object-cover transition-transform duration-300 ease-[var(--ease-out)]"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted">
              No preview
            </div>
          )}
        </Link>

        <div className="pointer-events-none absolute top-2 right-11 left-2 flex flex-wrap gap-1 sm:top-3 sm:right-12 sm:left-3 sm:gap-1.5">
          {product.isNewArrival ? (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-canvas/90 px-2 py-0.5 font-mono text-[9px] font-medium tracking-wider text-ink uppercase backdrop-blur-xs sm:px-2.5 sm:text-[10px]">
              New
            </span>
          ) : product.isBestSeller ? (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-canvas/90 px-2 py-0.5 font-mono text-[9px] font-medium tracking-wider text-ink uppercase backdrop-blur-xs sm:px-2.5 sm:text-[10px]">
              Best Seller
            </span>
          ) : null}
          {hasDiscount && (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-bronze px-2 py-0.5 font-mono text-[9px] font-medium tabular-nums text-white sm:px-2.5 sm:text-[10px]">
              {discountRupees >= 500 ? `Save ${formatINR(discountRupees)}` : `-${discountPct}%`}
            </span>
          )}
          {(product.totalStock <= 0 || variantOut) && (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-ink/85 px-2 py-0.5 font-mono text-[9px] text-canvas uppercase sm:px-2.5 sm:text-[10px]">
              Sold Out
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => void toggleWishlist(product.id)}
          aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className="absolute top-2 right-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-canvas/90 text-ink shadow-xs backdrop-blur-xs transition-transform duration-150 ease-[var(--ease-out)] hover:scale-105 active:scale-[0.97] sm:top-3 sm:right-3"
        >
          <Heart
            className={`h-3.5 w-3.5 ${wishlisted ? 'fill-bronze text-bronze' : 'text-ink'}`}
          />
        </button>

        {activeVariant && !variantOut && (
          <button
            type="button"
            onClick={() => void addToCart(activeVariant.id, 1, true)}
            className="absolute right-2 bottom-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-ink/95 px-2.5 py-1.5 text-[10px] font-medium text-canvas opacity-100 shadow-sm transition-[transform,opacity,background-color] duration-200 ease-[var(--ease-out)] hover:bg-ink focus-visible:translate-y-0 focus-visible:opacity-100 active:scale-[0.97] sm:right-3 sm:bottom-3 sm:translate-y-2 sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-[11px] sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100"
          >
            <Plus className="h-3.5 w-3.5" />
            Quick Add
          </button>
        )}
      </div>

      <div className="mt-3 flex min-w-0 flex-1 flex-col justify-between sm:mt-3.5">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
            <span className="min-w-0 truncate">
              {product.brand?.name ?? product.category?.name ?? 'NexaStore'}
            </span>
            {product.reviewCount > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 font-mono tabular-nums text-ink">
                <Star className="h-3 w-3 fill-bronze text-bronze" />
                {product.averageRating.toFixed(1)}
              </span>
            )}
          </div>
          <Link
            href={`/products/${product.slug}`}
            title={product.title}
            className="mt-1 line-clamp-2 min-w-0 text-xs font-medium leading-snug text-ink transition-colors hover:text-bronze sm:text-sm"
          >
            {product.title}
          </Link>
          {product.shortDescription && (
            <p className="mt-1 hidden line-clamp-1 text-[11px] text-muted sm:block">
              {product.shortDescription}
            </p>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 sm:mt-2.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 sm:gap-2">
            <span className="font-mono text-xs font-semibold tabular-nums text-ink sm:text-sm">
              {formatINR(activePrice)}
            </span>
            {hasDiscount && (
              <span className="font-mono text-[11px] tabular-nums text-muted line-through sm:text-xs">
                {formatINR(activeCompareAt!)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {product.variants.slice(0, 4).map((v) => {
              const isSelected = v.id === activeVariant?.id
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  title={`${v.optionColor} — ${formatINR(v.price)}`}
                  aria-label={`Select ${v.optionColor}`}
                  aria-pressed={isSelected}
                  className={`h-3.5 w-3.5 rounded-full border transition ${
                    isSelected
                      ? 'border-ink ring-2 ring-ink/25 ring-offset-1 ring-offset-canvas'
                      : 'border-hairline hover:scale-110'
                  }`}
                  style={{ backgroundColor: v.colorHex || '#1c1b1a' }}
                />
              )
            })}
          </div>
        </div>
      </div>
    </article>
  )
}
