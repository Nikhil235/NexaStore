'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'
import { formatINR } from '@/lib/commerce/pricing'

export default function CartPage() {
  const {
    cart,
    cartLoading,
    updateCartItem,
    removeCartItem,
    applyCoupon,
    removeCoupon,
  } = useStorefront()
  const [couponInput, setCouponInput] = useState('')
  const [applyingCoupon, setApplyingCoupon] = useState(false)

  const items = cart?.items ?? []
  const quote = cart?.quote

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!couponInput.trim()) return
    setApplyingCoupon(true)
    const ok = await applyCoupon(couponInput.trim())
    if (ok) setCouponInput('')
    setApplyingCoupon(false)
  }

  if (cartLoading) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="text-sm text-muted">Loading your shopping bag…</p>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="border-b border-hairline pb-5 sm:pb-6">
        <p className="font-mono text-[11px] tracking-[0.2em] text-muted uppercase">Shopping Bag</p>
        <h1 className="mt-1 font-display text-3xl text-ink sm:text-5xl">
          Your Bag ({cart?.itemCount ?? 0})
        </h1>
      </div>

      {items.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-hairline bg-surface/60 px-6 py-16 text-center sm:mt-12 sm:py-20">
          <ShoppingBag className="mx-auto h-10 w-10 text-muted" />
          <h2 className="mt-4 font-display text-3xl text-ink">Your bag is currently empty.</h2>
          <p className="mt-2 text-xs text-muted">
            Discover acoustic instruments, CNC keyboards, titanium wearables, and travel carry.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-xs font-medium text-canvas"
          >
            Explore Catalog <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 sm:mt-10 sm:gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex gap-3.5 rounded-2xl border border-hairline bg-surface p-4 sm:gap-5 sm:p-5"
              >
                <Link
                  href={`/products/${item.productSlug}`}
                  className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-soft sm:h-28 sm:w-28"
                >
                  {item.imageUrl && (
                    <Image
                      src={item.imageUrl}
                      alt={item.imageAlt}
                      fill
                      sizes="(max-width: 640px) 80px, 112px"
                      className="object-cover"
                    />
                  )}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 sm:gap-4">
                  <div className="flex items-start justify-between gap-2 sm:gap-4">
                    <div className="min-w-0">
                      <Link
                        href={`/products/${item.productSlug}`}
                        className="line-clamp-2 text-sm font-medium text-ink hover:underline sm:text-base"
                      >
                        {item.productTitle}
                      </Link>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted sm:text-xs">
                        SKU {item.sku} · HSN {item.hsnCode} · {item.gstRate}% GST incl.
                      </p>
                      {item.availableVariants.length > 1 && (
                        <div className="mt-2">
                          <select
                            aria-label="Select variant"
                            value={item.variantId}
                            onChange={(e) =>
                              void updateCartItem(item.id, item.quantity, e.target.value)
                            }
                            className="max-w-full rounded-lg border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink"
                          >
                            {item.availableVariants.map((v) => (
                              <option key={v.id} value={v.id} disabled={v.availableStock <= 0}>
                                {v.title} ({formatINR(v.price)})
                                {v.availableStock <= 0 ? ' — Sold Out' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeCartItem(item.id)}
                      className="shrink-0 rounded-full p-1.5 text-muted hover:bg-stone-soft hover:text-red-600"
                      aria-label={`Remove ${item.productTitle}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                    <div className="flex items-center gap-3">
                      <div className="inline-flex items-center rounded-full border border-hairline bg-canvas">
                        <button
                          type="button"
                          onClick={() => void updateCartItem(item.id, item.quantity - 1)}
                          className="px-3 py-1.5 text-muted hover:text-ink"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-8 text-center font-mono text-xs font-medium text-ink">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= item.availableStock}
                          onClick={() => void updateCartItem(item.id, item.quantity + 1)}
                          className="px-3 py-1.5 text-muted hover:text-ink disabled:opacity-40"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-[11px] text-muted">
                        {item.availableStock} available
                      </span>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-base font-semibold text-ink">
                        {formatINR(item.unitPrice * item.quantity)}
                      </p>
                      <p className="font-mono text-[11px] text-muted">
                        {formatINR(item.unitPrice)} each
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {quote && (
            <aside className="space-y-5 lg:col-span-4">
              <div className="rounded-2xl border border-hairline bg-surface p-6">
                <h2 className="font-display text-2xl text-ink">Order Summary</h2>

                {/* Coupon Code */}
                <div className="mt-5 border-b border-hairline pb-5">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                    <Tag className="h-3.5 w-3.5 text-bronze" />
                    Promo / Coupon Code
                  </p>
                  {quote.couponCode ? (
                    <div className="mt-2 flex items-center justify-between rounded-xl border border-sage/30 bg-sage/10 px-3.5 py-2 text-xs text-sage">
                      <span className="font-mono font-semibold">{quote.couponCode} applied</span>
                      <button
                        type="button"
                        onClick={() => void removeCoupon()}
                        aria-label="Remove coupon"
                        className="hover:opacity-75"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyCoupon} className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="Try NEXA10 or WELCOME500"
                        className="h-10 min-w-0 flex-1 rounded-xl border border-hairline bg-canvas px-3 font-mono text-base text-ink uppercase focus:border-ink focus:outline-none sm:text-xs"
                      />
                      <button
                        type="submit"
                        disabled={applyingCoupon}
                        className="shrink-0 rounded-xl bg-ink px-4 text-xs font-medium text-canvas"
                      >
                        Apply
                      </button>
                    </form>
                  )}
                </div>

                <div className="mt-5 space-y-2.5 text-xs">
                  <div className="flex justify-between text-muted">
                    <span>Subtotal (incl. GST)</span>
                    <span className="font-mono text-ink">{formatINR(quote.subtotal)}</span>
                  </div>
                  {quote.discountTotal > 0 && (
                    <div className="flex justify-between text-sage">
                      <span>Coupon Discount</span>
                      <span className="font-mono">-{formatINR(quote.discountTotal)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-muted">
                    <span>Estimated GST Included</span>
                    <span className="font-mono text-ink">{formatINR(quote.taxTotal, true)}</span>
                  </div>
                  <div className="flex justify-between text-muted">
                    <span>Standard Shipping</span>
                    <span className="font-mono text-ink">
                      {quote.shippingTotal === 0 ? 'FREE' : formatINR(quote.shippingTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-hairline pt-3 text-base font-semibold text-ink">
                    <span>Estimated Total</span>
                    <span className="font-mono">{formatINR(quote.grandTotal)}</span>
                  </div>
                </div>

                <Link
                  href="/checkout"
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3.5 text-sm font-medium text-canvas transition hover:opacity-90"
                >
                  Proceed to Checkout
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <p className="mt-3 text-center text-[11px] text-muted">
                  Exact CGST/SGST vs. IGST & COD eligibility calculated by Indian state & pincode at
                  checkout.
                </p>
              </div>
            </aside>
          )}
        </div>
      )}
    </section>
  )
}
