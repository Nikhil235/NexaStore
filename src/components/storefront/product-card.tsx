'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Heart, Plus, Star } from 'lucide-react'
import type { ProductCardItem, SerializedProduct } from '@/lib/commerce/cache'
import { formatINR } from '@/lib/commerce/pricing'
import { useStorefront } from '@/components/providers/storefront-provider'

export function ProductCard({ product }: { product: ProductCardItem | SerializedProduct }) {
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
  const discountPct = hasDiscount
    ? Math.round(((activeCompareAt! - activePrice) / activeCompareAt!) * 100)
    : 0
  const variantOut = activeVariant ? activeVariant.availableStock <= 0 : product.totalStock <= 0
  const isOutOfStock = product.totalStock <= 0 || variantOut
  const badgeText = isOutOfStock ? 'Sold Out' : hasDiscount ? `-${discountPct}%` : null

  const optimisticPayload = activeVariant
    ? {
        productId: product.id,
        productSlug: product.slug,
        productTitle: product.title,
        variantId: activeVariant.id,
        variantTitle:
          'title' in activeVariant && typeof activeVariant.title === 'string' && activeVariant.title
            ? activeVariant.title
            : activeVariant.optionColor || 'Standard',
        sku:
          'sku' in activeVariant && typeof activeVariant.sku === 'string'
            ? activeVariant.sku
            : undefined,
        optionColor: activeVariant.optionColor,
        optionEdition:
          'optionEdition' in activeVariant && typeof activeVariant.optionEdition === 'string'
            ? activeVariant.optionEdition
            : undefined,
        unitPrice: activePrice,
        compareAtPrice: activeCompareAt,
        availableStock: activeVariant.availableStock,
        imageUrl: product.primaryImage?.url ?? null,
        imageAlt: product.primaryImage?.alt ?? product.title,
      }
    : undefined

  const specLine =
    'keySpecs' in product && Array.isArray(product.keySpecs) && product.keySpecs.length > 0
      ? product.keySpecs.join(' · ')
      : 'specs' in product && Array.isArray(product.specs) && product.specs.length > 0
        ? product.specs
            .slice(0, 2)
            .map((s) => (s.value.length <= 12 && s.label ? `${s.label}: ${s.value}` : s.value))
            .filter(Boolean)
            .join(' · ')
        : product.shortDescription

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
              className="product-card-img object-cover transition-transform duration-200 ease-[var(--ease-out)]"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted">
              No preview
            </div>
          )}
        </Link>

        {badgeText && (
          <div className="pointer-events-none absolute top-2.5 left-2.5">
            <span
              className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                isOutOfStock ? 'bg-ink text-canvas uppercase' : 'bg-bronze text-white'
              }`}
            >
              {badgeText}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void toggleWishlist(product.id)}
          aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className="absolute top-2.5 right-2.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface text-ink transition-transform duration-150 ease-[var(--ease-out)] hover:border-ink/40 active:scale-[0.97]"
        >
          <Heart
            className={`h-3.5 w-3.5 ${wishlisted ? 'fill-bronze text-bronze' : 'text-ink'}`}
          />
        </button>

        {activeVariant && !variantOut && (
          <button
            type="button"
            onClick={() => void addToCart(activeVariant.id, 1, true, optimisticPayload)}
            className="hidden sm:inline-flex absolute right-3 bottom-3 translate-y-2 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3.5 py-2 text-[11px] font-medium text-canvas opacity-0 shadow-sm transition-[transform,opacity] duration-200 ease-[var(--ease-out)] focus-visible:translate-y-0 focus-visible:opacity-100 active:scale-[0.97] sm:group-hover:translate-y-0 sm:group-hover:opacity-100"
          >
            <Plus className="h-3.5 w-3.5" />
            Add to Bag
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
                <span className="text-muted">({product.reviewCount})</span>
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
          {specLine && (
            <p className="mt-1 line-clamp-1 text-[11px] text-muted">{specLine}</p>
          )}
        </div>

        <div className="mt-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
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
            <div className="flex items-center gap-1">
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
                    className="-m-1 inline-flex items-center justify-center rounded-full p-1.5"
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full border transition ${
                        isSelected
                          ? 'border-ink ring-2 ring-ink/25 ring-offset-1 ring-offset-canvas'
                          : 'border-hairline hover:scale-110'
                      }`}
                      style={{ backgroundColor: v.colorHex || '#1c1b1a' }}
                    />
                  </button>
                )
              })}
            </div>
          </div>

          {activeVariant && !variantOut && (
            <button
              type="button"
              onClick={() => void addToCart(activeVariant.id, 1, true, optimisticPayload)}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-surface text-[11px] font-medium text-ink transition hover:border-ink sm:hidden"
            >
              <Plus className="h-3 w-3" />
              Add to Bag
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
