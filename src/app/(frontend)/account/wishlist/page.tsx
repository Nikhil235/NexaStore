'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Heart, ShoppingBag, Trash2 } from 'lucide-react'
import type { SerializedProduct } from '@/lib/commerce/cache'
import { formatINR } from '@/lib/commerce/pricing'
import { useStorefront } from '@/components/providers/storefront-provider'

export default function AccountWishlistPage() {
  const { addToCart, toggleWishlist } = useStorefront()
  const [products, setProducts] = useState<SerializedProduct[]>([])
  const [loading, setLoading] = useState(true)

  const load = () => {
    setLoading(true)
    fetch('/api/wishlist', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setProducts(json.data.products ?? [])
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink">Saved Wishlist</h1>
        <p className="mt-1 text-xs text-muted">Move saved items directly into your shopping bag.</p>
      </div>

      {loading ? (
        <p className="text-xs text-muted">Loading wishlist…</p>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-hairline bg-surface p-12 text-center">
          <Heart className="mx-auto h-8 w-8 text-muted" />
          <p className="mt-3 text-sm font-medium text-ink">Your wishlist is empty</p>
          <Link
            href="/products"
            className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-xs font-medium text-canvas"
          >
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {products.map((p) => {
            const v = p.variants.find((x) => x.availableStock > 0) ?? p.variants[0]
            return (
              <div
                key={p.id}
                className="flex gap-3.5 rounded-2xl border border-hairline bg-surface p-4 sm:gap-4"
              >
                <Link
                  href={`/products/${p.slug}`}
                  className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-soft sm:h-24 sm:w-24"
                >
                  {p.primaryImage && (
                    <Image
                      src={p.primaryImage.url}
                      alt={p.primaryImage.alt}
                      fill
                      sizes="(max-width: 640px) 80px, 96px"
                      className="object-cover"
                    />
                  )}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div>
                    <Link
                      href={`/products/${p.slug}`}
                      className="line-clamp-2 text-sm font-medium text-ink hover:underline"
                    >
                      {p.title}
                    </Link>
                    <p className="mt-1 font-mono text-xs font-semibold text-ink">
                      {formatINR(p.basePrice)}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {v && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await addToCart(v.id, 1, true, {
                            productId: p.id,
                            productSlug: p.slug,
                            productTitle: p.title,
                            variantId: v.id,
                            variantTitle: v.title,
                            sku: v.sku,
                            optionColor: v.optionColor,
                            optionEdition: v.optionEdition,
                            unitPrice: v.price,
                            compareAtPrice: v.compareAtPrice,
                            availableStock: v.availableStock,
                            imageUrl: v.image?.url ?? p.primaryImage?.url ?? null,
                            imageAlt: v.image?.alt ?? p.primaryImage?.alt ?? p.title,
                          })
                          if (ok) {
                            await toggleWishlist(p.id)
                            load()
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[11px] font-medium text-canvas"
                      >
                        <ShoppingBag className="h-3 w-3" />
                        Move to Bag
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await toggleWishlist(p.id)
                        load()
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[11px] text-muted hover:text-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
