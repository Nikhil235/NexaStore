'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2, Truck, X } from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'
import { formatINR } from '@/lib/commerce/pricing'

interface PublicCoupon {
  code: string
  description: string
  type: 'percentage' | 'fixed'
  value: number
  minOrderAmount: number
}

interface CrossSellProduct {
  id: string
  title: string
  slug: string
  basePrice: number
  primaryImage: { url: string; alt: string } | null
  variants: Array<{ id: string; availableStock: number }>
}

export function CartDrawer({ freeShippingThreshold }: { freeShippingThreshold: number }) {
  const {
    cart,
    cartSyncing,
    cartDrawerOpen,
    setCartDrawerOpen,
    addToCart,
    updateCartItem,
    removeCartItem,
    applyCoupon,
  } = useStorefront()

  const [offersOpen, setOffersOpen] = useState(false)
  const [offers, setOffers] = useState<PublicCoupon[]>([])
  const [crossSells, setCrossSells] = useState<CrossSellProduct[]>([])

  useEffect(() => {
    if (!cartDrawerOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCartDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [cartDrawerOpen, setCartDrawerOpen])

  useEffect(() => {
    if (!cartDrawerOpen) return
    if (offers.length === 0) {
      fetch('/api/coupons/public')
        .then((r) => r.json())
        .then((j) => {
          if (j?.success && Array.isArray(j.data?.coupons)) setOffers(j.data.coupons)
        })
        .catch(() => {})
    }
    if (crossSells.length === 0) {
      fetch('/api/products?sort=bestsellers&limit=6')
        .then((r) => r.json())
        .then((j) => {
          if (j?.success && Array.isArray(j.data?.products)) setCrossSells(j.data.products)
        })
        .catch(() => {})
    }
  }, [cartDrawerOpen, offers.length, crossSells.length])

  const items = cart?.items ?? []
  const quote = cart?.quote
  const remaining = quote?.freeShippingRemaining ?? freeShippingThreshold
  const progressPct = Math.min(
    100,
    Math.round(((freeShippingThreshold - remaining) / Math.max(1, freeShippingThreshold)) * 100),
  )

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end bg-ink/45 backdrop-blur-xs transition-opacity duration-200 ease-[var(--ease-out)] ${
        cartDrawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none invisible opacity-0'
      }`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!cartDrawerOpen}
      aria-label="Shopping Bag"
      onClick={() => setCartDrawerOpen(false)}
    >
      <div
        className={`flex h-dvh w-full max-w-md flex-col border-l border-hairline bg-canvas shadow-2xl transition-transform duration-200 ease-[var(--ease-drawer)] ${
          cartDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-ink" />
            <h2 className="font-display text-2xl text-ink">Your Bag</h2>
            <span className="font-mono text-xs tabular-nums text-muted">
              ({cart?.itemCount ?? 0})
            </span>
            {cartSyncing && (
              <span className="font-mono text-[10px] tracking-wide text-muted">Syncing…</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(false)}
            className="rounded-full p-1.5 text-muted hover:bg-stone-soft hover:text-ink"
            aria-label="Close bag"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {items.length > 0 && (() => {
          const primaryOffer = offers[0]
          return (
            <div className="border-b border-hairline bg-stone-soft/70 px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink">
                <div className="flex items-center gap-2">
                  <Truck className="h-3.5 w-3.5 shrink-0 text-bronze" />
                  {remaining <= 0 ? (
                    !quote?.couponCode && primaryOffer ? (
                      <span>
                        Free insured shipping unlocked.{' '}
                        <strong className="font-medium text-bronze">
                          Use code {primaryOffer.code} (
                          {primaryOffer.type === 'percentage'
                            ? `${primaryOffer.value}% off`
                            : `${formatINR(primaryOffer.value)} off`}
                          )
                        </strong>
                      </span>
                    ) : quote?.couponCode ? (
                      <span>Free insured delivery + {quote.couponCode} applied.</span>
                    ) : (
                      <span>Free insured shipping unlocked across India.</span>
                    )
                  ) : (
                    <span>
                      Add <strong className="font-mono tabular-nums">{formatINR(remaining)}</strong> more for free
                      insured shipping.
                    </span>
                  )}
                </div>
                {remaining <= 0 && !quote?.couponCode && primaryOffer && (
                  <button
                    type="button"
                    onClick={() => void applyCoupon(primaryOffer.code)}
                    className="shrink-0 rounded-full bg-ink px-2.5 py-1 font-mono text-[10px] font-medium text-canvas hover:opacity-90"
                  >
                    Apply {primaryOffer.code}
                  </button>
                )}
              </div>
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-hairline">
                <div
                  className="h-full w-full origin-left rounded-full bg-bronze transition-transform duration-200 ease-[var(--ease-out)]"
                  style={{ transform: `scaleX(${progressPct / 100})` }}
                />
              </div>
            </div>
          )
        })()}

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-soft text-muted">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="mt-4 font-display text-2xl text-ink">Your bag is empty</p>
              <p className="mt-1 max-w-xs text-xs text-muted">
                Browse headphones, keyboards, chargers, and desk accessories.
              </p>
              <Link
                href="/products"
                onClick={() => setCartDrawerOpen(false)}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink px-6 py-2.5 text-xs font-medium text-canvas transition hover:opacity-90"
              >
                Explore Catalog
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {items.map((item) => (
                <li key={item.id} className="flex gap-4 py-4">
                  <Link
                    href={`/products/${item.productSlug}`}
                    onClick={() => setCartDrawerOpen(false)}
                    className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-soft"
                  >
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/products/${item.productSlug}`}
                          onClick={() => setCartDrawerOpen(false)}
                          className="line-clamp-1 text-sm font-medium text-ink hover:underline"
                        >
                          {item.productTitle}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void removeCartItem(item.id)}
                          className="text-muted hover:text-red-600"
                          aria-label={`Remove ${item.productTitle}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">{item.variantTitle}</p>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-full border border-hairline bg-surface">
                        <button
                          type="button"
                          onClick={() => void updateCartItem(item.id, item.quantity - 1)}
                          className="flex h-9 w-9 items-center justify-center text-muted hover:text-ink"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-6 text-center font-mono text-xs text-ink">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= item.availableStock}
                          onClick={() => void updateCartItem(item.id, item.quantity + 1)}
                          className="flex h-9 w-9 items-center justify-center text-muted hover:text-ink disabled:opacity-40"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="font-mono text-sm font-medium text-ink">
                        {formatINR(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {items.length > 0 && (() => {
            const inCartProductIds = new Set(items.map((i) => i.productId))
            const suggestions = crossSells
              .filter(
                (p) =>
                  !inCartProductIds.has(p.id) &&
                  p.variants.some((v) => v.availableStock > 0),
              )
              .slice(0, 2)
            if (suggestions.length === 0) return null
            return (
              <div className="mt-4 border-t border-hairline pt-4">
                <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
                  Complete Your Setup
                </p>
                <div className="mt-2.5 space-y-2.5">
                  {suggestions.map((p) => {
                    const variant = p.variants.find((v) => v.availableStock > 0) ?? p.variants[0]
                    if (!variant) return null
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-stone-soft">
                            {p.primaryImage?.url && (
                              <Image
                                src={p.primaryImage.url}
                                alt={p.title}
                                fill
                                sizes="44px"
                                className="object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-ink">{p.title}</p>
                            <p className="font-mono text-[11px] text-muted">
                              {formatINR(p.basePrice)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void addToCart(variant.id, 1, false, {
                              productId: p.id,
                              productSlug: p.slug,
                              productTitle: p.title,
                              variantId: variant.id,
                              variantTitle: 'Standard',
                              unitPrice: p.basePrice,
                              availableStock: variant.availableStock,
                              imageUrl: p.primaryImage?.url ?? null,
                              imageAlt: p.primaryImage?.alt ?? p.title,
                            })
                          }
                          className="shrink-0 rounded-full border border-hairline bg-canvas px-3 py-1 text-[11px] font-medium text-ink transition hover:border-ink"
                        >
                          + Add
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}
        </div>

        {items.length > 0 && quote && (
          <div className="border-t border-hairline bg-surface px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5 sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {offers.length > 0 && (
              <div className="mb-3 border-b border-hairline pb-3">
                <button
                  type="button"
                  onClick={() => setOffersOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-ink"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-bronze" />
                    Available Offers ({offers.length})
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    {offersOpen ? 'Hide' : 'Apply'}
                  </span>
                </button>
                {offersOpen && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {offers.map((offer) => (
                      <button
                        key={offer.code}
                        type="button"
                        onClick={() => void applyCoupon(offer.code)}
                        className="rounded-lg border border-hairline bg-canvas px-2.5 py-1 text-[11px] font-mono text-ink hover:border-ink"
                        title={offer.description}
                      >
                        {offer.code} ·{' '}
                        {offer.type === 'percentage' ? `${offer.value}% off` : `${formatINR(offer.value)} off`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-muted">
                <span>Subtotal (incl. GST)</span>
                <span className="font-mono text-ink">{formatINR(quote.subtotal)}</span>
              </div>
              {quote.discountTotal > 0 && (
                <div className="flex justify-between text-sage">
                  <span>Discount ({quote.couponCode})</span>
                  <span className="font-mono">-{formatINR(quote.discountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between text-muted">
                <span>Estimated Standard Shipping</span>
                <span className="font-mono text-ink">
                  {quote.shippingTotal === 0 ? 'FREE' : formatINR(quote.shippingTotal)}
                </span>
              </div>
              <div className="flex justify-between border-t border-hairline pt-2 text-sm font-semibold text-ink">
                <span>Estimated Total</span>
                <span className="font-mono">{formatINR(quote.grandTotal)}</span>
              </div>
            </div>
            {(quote.discountTotal > 0 || quote.shippingTotal === 0) && (
              <div className="mt-3 rounded-xl bg-sage/10 px-3 py-2 text-center text-[11px] font-medium text-sage">
                You’re saving{' '}
                <strong className="font-mono">
                  {formatINR(quote.discountTotal + (quote.shippingTotal === 0 ? quote.standardShippingFee : 0))}
                </strong>{' '}
                on this order
              </div>
            )}
            <div className="mt-3.5 space-y-2.5">
              <Link
                href="/checkout"
                onClick={() => setCartDrawerOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-xs font-semibold text-canvas transition hover:opacity-90"
              >
                Proceed to Checkout · <span className="font-mono">{formatINR(quote.grandTotal)}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <p className="text-center text-[10px] text-muted">
                Razorpay UPI &amp; Cards · 14-Day Returns · Instant GST Invoice
              </p>
              <div className="text-center">
                <Link
                  href="/cart"
                  onClick={() => setCartDrawerOpen(false)}
                  className="text-[11px] font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
                >
                  View full bag &amp; edit items
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
