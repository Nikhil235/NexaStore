'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Heart,
  HelpCircle,
  MapPin,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  ThumbsUp,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  ProductCardItem,
  SerializedProduct,
  SerializedReview,
  SerializedStoreSettings,
} from '@/lib/commerce/cache'
import { trackEcommerceEvent } from '@/lib/commerce/analytics-client'
import { formatINR } from '@/lib/commerce/pricing'
import { useStorefront } from '@/components/providers/storefront-provider'

interface ProductDetailClientProps {
  product: SerializedProduct
  initialReviews: SerializedReview[]
  settings: SerializedStoreSettings
  bundlePartner?: ProductCardItem | null
}

export function ProductDetailClient({
  product,
  initialReviews,
  settings,
  bundlePartner = null,
}: ProductDetailClientProps) {
  const router = useRouter()
  const { user, addToCart, toggleWishlist } = useStorefront()

  const initialVariant =
    product.variants.find((v) => v.availableStock > 0) ?? product.variants[0]
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariant?.id ?? '')
  const [activeImageIdx, setActiveImageIdx] = useState(0)
  const [variantImageOverride, setVariantImageOverride] = useState<{
    id: string
    url: string
    alt: string
    width: number
    height: number
  } | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 })
  const [quantity, setQuantity] = useState(1)
  const [adding, setAdding] = useState(false)

  // India Pincode ETA & COD Checker
  const [pincode, setPincode] = useState('')
  const [pinStatus, setPinStatus] = useState<{
    serviceable: boolean
    standardEta: string
    expressEta: string
    codAvailable: boolean
    carrier: string
    message: string
  } | null>(null)
  const [checkingPin, setCheckingPin] = useState(false)

  // Review submission & helpful state
  const [reviews, setReviews] = useState<SerializedReview[]>(initialReviews)
  const [votedReviews, setVotedReviews] = useState<Record<string, boolean>>({})
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewTitle, setReviewTitle] = useState('')
  const [reviewBody, setReviewBody] = useState('')
  const [reviewPhotosRaw, setReviewPhotosRaw] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)

  // Back-in-stock Notify Me state
  const [notifyEmail, setNotifyEmail] = useState('')
  const [notifySubmitted, setNotifySubmitted] = useState<string | null>(null)
  const [submittingNotify, setSubmittingNotify] = useState(false)

  // Legal Metrology accordion
  const [metrologyOpen, setMetrologyOpen] = useState(false)

  // Product Q&A state
  const [questions, setQuestions] = useState<
    Array<{
      id: string
      authorName: string
      question: string
      answer: string
      answeredBy: string
      createdAt: string
    }>
  >([])
  const [qaName, setQaName] = useState('')
  const [qaEmail, setQaEmail] = useState('')
  const [qaQuestion, setQaQuestion] = useState('')
  const [submittingQa, setSubmittingQa] = useState(false)

  // CRO: Live IST 2 PM dispatch countdown & concrete arrival date (client-only to prevent hydration drift)
  const [dispatchInfo, setDispatchInfo] = useState<{ cutoffText: string; arrivalText: string } | null>(
    null,
  )
  // CRO: Frequently Bought Together state
  const [bundleIncluded, setBundleIncluded] = useState(true)
  const [addingBundle, setAddingBundle] = useState(false)
  // CRO: Review filtering
  const [reviewFilter, setReviewFilter] = useState<'all' | 'verified' | 'photos'>('all')

  useEffect(() => {
    const updateDispatch = () => {
      const nowUtc = Date.now()
      const istOffsetMs = 5.5 * 3600_000
      const istNow = new Date(nowUtc + istOffsetMs)
      const istHour = istNow.getUTCHours()
      const istMin = istNow.getUTCMinutes()
      const cutoffMinutes = 14 * 60
      const currentMinutes = istHour * 60 + istMin
      const sameDay = currentMinutes < cutoffMinutes
      const minsLeft = sameDay
        ? cutoffMinutes - currentMinutes
        : 24 * 60 - currentMinutes + cutoffMinutes
      const hrs = Math.floor(minsLeft / 60)
      const remMins = minsLeft % 60
      const daysToAdd = pinStatus?.serviceable
        ? pinStatus.carrier.toLowerCase().includes('blue') || pinStatus.standardEta.includes('2')
          ? sameDay
            ? 2
            : 3
          : sameDay
            ? 4
            : 5
        : sameDay
          ? 2
          : 3
      const arrival = new Date(nowUtc + daysToAdd * 86_400_000)
      const formattedDate = arrival.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
      setDispatchInfo({
        cutoffText: sameDay
          ? `Order in ${hrs}h ${remMins}m for same-day ${settings.warehouseCity} dispatch`
          : `Ships tomorrow morning from ${settings.warehouseCity} (${hrs}h ${remMins}m to cutoff)`,
        arrivalText: `Estimated arrival by ${formattedDate}`,
      })
    }
    updateDispatch()
    const timer = setInterval(updateDispatch, 60_000)
    return () => clearInterval(timer)
  }, [pinStatus, settings.warehouseCity])

  useEffect(() => {
    trackEcommerceEvent('view_item', {
      currency: 'INR',
      value: product.basePrice,
      items: [{ id: product.id, name: product.title, price: product.basePrice, quantity: 1 }],
    })
    fetch(`/api/questions?productId=${encodeURIComponent(product.id)}`)
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && Array.isArray(j.data?.questions)) setQuestions(j.data.questions)
      })
      .catch(() => {})
  }, [product.id, product.title, product.basePrice])

  useEffect(() => {
    if (user?.email) {
      setNotifyEmail((prev) => prev || user.email)
      setQaName((prev) => prev || user.name)
      setQaEmail((prev) => prev || user.email)
    }
  }, [user])

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0]
  const gallery =
    product.images.length > 0
      ? product.images
      : product.primaryImage
        ? [{ media: product.primaryImage, alt: product.title, isPrimary: true }]
        : []
  const activeMedia = variantImageOverride ?? gallery[activeImageIdx]?.media ?? product.primaryImage

  const price = selectedVariant?.price ?? product.basePrice
  const compareAt = selectedVariant?.compareAtPrice ?? product.compareAtPrice
  const hasDiscount = Boolean(compareAt && compareAt > price)
  const discountPct = hasDiscount ? Math.round(((compareAt! - price) / compareAt!) * 100) : 0
  const availableStock = selectedVariant?.availableStock ?? 0
  const wishlisted = Boolean(user?.wishlistIds?.includes(product.id))

  const handleAddToCart = async (goCheckout = false) => {
    if (!selectedVariant || availableStock <= 0) return
    setAdding(true)
    const ok = await addToCart(selectedVariant.id, quantity, !goCheckout)
    setAdding(false)
    if (ok && goCheckout) {
      router.push('/checkout')
    }
  }

  const handlePincodeCheck = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pincode.trim()) return
    setCheckingPin(true)
    try {
      const res = await fetch(`/api/serviceability?pincode=${encodeURIComponent(pincode.trim())}`)
      const json = await res.json()
      if (json.success) setPinStatus(json.data)
    } finally {
      setCheckingPin(false)
    }
  }

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) {
      toast.info('Please sign in to submit a verified review.')
      router.push(`/login?redirect=/products/${product.slug}`)
      return
    }
    setSubmittingReview(true)
    try {
      const photoUrls = reviewPhotosRaw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3)
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          rating: reviewRating,
          title: reviewTitle,
          body: reviewBody,
          photoUrls,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to submit review.')
        return
      }
      toast.success(json.data.message)
      setReviewTitle('')
      setReviewBody('')
      setReviewPhotosRaw('')
    } finally {
      setSubmittingReview(false)
    }
  }

  const handleHelpfulVote = async (reviewId: string) => {
    if (votedReviews[reviewId]) return
    const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/helpful`, {
      method: 'POST',
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      toast.info(json?.error?.message || 'Already marked helpful.')
      return
    }
    setVotedReviews((prev) => ({ ...prev, [reviewId]: true }))
    setReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, helpfulCount: json.data.helpfulCount } : r)),
    )
  }

  const handleStockNotify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!notifyEmail.trim()) return
    setSubmittingNotify(true)
    try {
      const res = await fetch('/api/stock-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: notifyEmail.trim(),
          productId: product.id,
          variantId: selectedVariant?.id,
          variantSku: selectedVariant?.sku,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to register restock alert.')
        return
      }
      setNotifySubmitted(json.data.message)
      toast.success(json.data.message)
    } finally {
      setSubmittingNotify(false)
    }
  }

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmittingQa(true)
    try {
      const res = await fetch('/api/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          authorName: qaName.trim() || 'Shopper',
          authorEmail: qaEmail.trim() || undefined,
          question: qaQuestion.trim(),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to submit question.')
        return
      }
      toast.success(json.data.message)
      setQaQuestion('')
    } finally {
      setSubmittingQa(false)
    }
  }

  return (
    <div className="space-y-12 pb-28 sm:space-y-20 lg:pb-0">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Gallery */}
        <div className="space-y-4 lg:col-span-7">
          <div
            className="group relative aspect-square overflow-hidden rounded-3xl border border-hairline bg-stone-soft"
            onMouseMove={(e) => {
              if (!zoomed) return
              const rect = e.currentTarget.getBoundingClientRect()
              const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100))
              const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100))
              setZoomOrigin({ x, y })
            }}
          >
            {activeMedia && (
              <Image
                src={activeMedia.url}
                alt={activeMedia.alt}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 58vw"
                style={zoomed ? { transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%` } : undefined}
                className={`object-cover transition-transform duration-200 ease-[var(--ease-out)] ${
                  zoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in'
                }`}
                onClick={() => setZoomed((z) => !z)}
              />
            )}
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              aria-pressed={zoomed}
              className="absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-full bg-canvas/90 px-3 py-1.5 text-xs font-medium text-ink shadow-xs backdrop-blur-xs"
            >
              <ZoomIn className="h-3.5 w-3.5" />
              {zoomed ? 'Reset Zoom' : 'Zoom'}
            </button>
          </div>

          {gallery.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {gallery.map((g, idx) => {
                const isThumbActive = !variantImageOverride && activeImageIdx === idx
                return (
                  <button
                    key={g.media.id + idx}
                    type="button"
                    aria-label={`View image ${idx + 1}: ${g.alt}`}
                    aria-pressed={isThumbActive}
                    onClick={() => {
                      setVariantImageOverride(null)
                      setActiveImageIdx(idx)
                      setZoomed(false)
                    }}
                    className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border transition-[border-color,opacity] duration-150 ${
                      isThumbActive
                        ? 'border-ink ring-2 ring-ink/15'
                        : 'border-hairline opacity-70 hover:opacity-100'
                    }`}
                  >
                    <Image
                      src={g.media.url}
                      alt={g.alt}
                      fill
                      sizes="80px"
                      className="object-cover"
                    />
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Buy Box */}
        <div className="space-y-6 lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.15em] text-muted uppercase">
              <span>{product.brand?.name ?? 'NexaStore'}</span>
              <span>·</span>
              <span>HSN {product.hsnCode}</span>
              {selectedVariant && (
                <>
                  <span>·</span>
                  <span>SKU {selectedVariant.sku}</span>
                </>
              )}
            </div>
            <h1 className="mt-2 font-display text-3xl leading-[1.08] tracking-tight text-ink sm:text-4xl lg:text-5xl">
              {product.title}
            </h1>
            {product.reviewCount > 0 && (
              <a
                href="#reviews"
                className="mt-3 inline-flex items-center gap-2 text-xs text-muted hover:text-ink"
              >
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-ink">
                  <Star className="h-3.5 w-3.5 fill-bronze text-bronze" />
                  {product.averageRating.toFixed(1)}
                </span>
                <span>({product.reviewCount} verified reviews)</span>
              </a>
            )}
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-2xl font-semibold text-ink sm:text-3xl">
                {formatINR(price)}
              </span>
              {hasDiscount && (
                <>
                  <span className="font-mono text-base text-muted line-through">
                    {formatINR(compareAt!)}
                  </span>
                  <span className="rounded-full bg-bronze/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-bronze">
                    Save {discountPct}%
                  </span>
                </>
              )}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Inclusive of {product.gstRate}% GST · B2B GST Tax Invoice generated automatically at checkout
            </p>
            {price >= 3000 && (
              <p className="mt-1.5 font-mono text-[11px] font-medium text-bronze">
                Or from {formatINR(Math.ceil(price / 6))}/mo · No-Cost EMI available on UPI, Cards &amp; Pay Later
              </p>
            )}

            <div className="mt-4 space-y-1.5 text-xs font-medium">
              {availableStock > 5 ? (
                <span className="inline-flex items-center gap-1.5 text-sage">
                  <CheckCircle2 className="h-4 w-4" />
                  In Stock — Ready to ship from {settings.warehouseCity}
                </span>
              ) : availableStock > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-bronze">
                  <CheckCircle2 className="h-4 w-4" />
                  Low Stock — Only {availableStock} left in studio inventory
                </span>
              ) : (
                <span className="text-red-600">Currently Out of Stock</span>
              )}
              {availableStock > 0 && dispatchInfo && (
                <p className="flex items-center gap-1.5 text-[11px] font-normal text-muted">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-bronze" />
                  <span>
                    {dispatchInfo.cutoffText} ·{' '}
                    <strong className="font-medium text-ink">{dispatchInfo.arrivalText}</strong>
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm leading-relaxed text-muted">{product.shortDescription}</p>
            <ul className="space-y-1.5 text-xs text-ink">
              {product.specs.slice(0, 2).map((s) => (
                <li key={s.label} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage" />
                  <span>
                    <strong className="font-medium">{s.label}:</strong> {s.value}
                  </span>
                </li>
              ))}
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage" />
                <span>
                  {product.warranty} · {product.returnWindowDays}-day doorstep returns
                </span>
              </li>
            </ul>
          </div>

          {/* Variant Selector */}
          {product.variants.length > 0 && (
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono tracking-[0.15em] text-muted uppercase">
                  Edition / Finish
                </span>
                <span className="font-medium text-ink">{selectedVariant?.title}</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {product.variants.map((v) => {
                  const active = v.id === selectedVariant?.id
                  const soldOut = v.availableStock <= 0
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedVariantId(v.id)
                        setQuantity(1)
                        setZoomed(false)
                        const matchedIdx = gallery.findIndex(
                          (g) =>
                            (g.variantSku && g.variantSku === v.sku) ||
                            (v.image && g.media.id === v.image.id),
                        )
                        if (matchedIdx !== -1) {
                          setVariantImageOverride(null)
                          setActiveImageIdx(matchedIdx)
                        } else if (v.image) {
                          setVariantImageOverride(v.image)
                        } else {
                          setVariantImageOverride(null)
                        }
                      }}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-[border-color,background-color,color] duration-150 ${
                        active
                          ? 'border-ink bg-ink text-canvas'
                          : 'border-hairline bg-surface text-ink hover:border-ink/50'
                      } ${soldOut ? 'opacity-55' : ''}`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-4 w-4 shrink-0 rounded-full border border-white/40"
                          style={{ backgroundColor: v.colorHex || '#1c1b1a' }}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">{v.optionColor || v.title}</p>
                          <p
                            className={`truncate text-[11px] ${
                              active ? 'text-canvas/75' : 'text-muted'
                            }`}
                          >
                            {v.optionEdition} {soldOut ? '· Sold Out' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {formatINR(v.price)}
                        </span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Quantity & Primary CTAs */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="inline-flex h-11 shrink-0 items-center rounded-full border border-hairline bg-surface sm:h-12">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 text-muted hover:text-ink sm:px-4"
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-7 text-center font-mono text-sm font-medium text-ink sm:min-w-8">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={quantity >= Math.max(1, availableStock)}
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, availableStock), q + 1))}
                  className="px-3 text-muted hover:text-ink disabled:opacity-40 sm:px-4"
                  aria-label="Increase quantity"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={adding || availableStock <= 0}
                onClick={() => void handleAddToCart(false)}
                className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-ink px-4 text-xs font-medium text-canvas transition hover:opacity-90 disabled:opacity-45 sm:h-12 sm:px-6 sm:text-sm"
              >
                <ShoppingBag className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {availableStock <= 0 ? 'Out of Stock' : adding ? 'Adding…' : 'Add to Bag'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void toggleWishlist(product.id)}
                aria-label="Toggle wishlist"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface text-ink transition hover:border-ink sm:h-12 sm:w-12"
              >
                <Heart
                  className={`h-4 w-4 ${wishlisted ? 'fill-bronze text-bronze' : 'text-ink'}`}
                />
              </button>
            </div>

            <button
              type="button"
              disabled={adding || availableStock <= 0}
              onClick={() => void handleAddToCart(true)}
              className="w-full rounded-full border border-ink bg-transparent py-3 text-sm font-medium text-ink transition hover:bg-ink hover:text-canvas disabled:opacity-45"
            >
              Buy Now — Express Checkout
            </button>

            {availableStock <= 0 && (
              <div
                id="back-in-stock-form"
                className="rounded-2xl border border-amber-500/40 bg-amber-50/70 p-4 text-xs dark:bg-amber-950/20"
              >
                <div className="flex items-center gap-2 font-medium text-ink">
                  <BellRing className="h-4 w-4 shrink-0 text-bronze" />
                  <span>
                    Notify Me When Back in Stock ({selectedVariant?.optionColor || product.title})
                  </span>
                </div>
                {notifySubmitted ? (
                  <p className="mt-2 text-sage">{notifySubmitted}</p>
                ) : (
                  <form onSubmit={handleStockNotify} className="mt-2.5 flex gap-2">
                    <input
                      type="email"
                      required
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      placeholder="you@domain.in"
                      className="h-10 min-w-0 flex-1 rounded-xl border border-hairline bg-surface px-3 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                    />
                    <button
                      type="submit"
                      disabled={submittingNotify}
                      className="shrink-0 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-50"
                    >
                      {submittingNotify ? 'Saving…' : 'Notify Me'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* India Pincode Delivery & COD Serviceability Checker */}
          <div className="rounded-2xl border border-hairline bg-stone-soft/60 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-ink">
              <MapPin className="h-4 w-4 shrink-0 text-bronze" />
              <span>Check Delivery ETA & COD for Your Indian Pincode</span>
            </div>
            <form onSubmit={handlePincodeCheck} className="mt-2.5 flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 560038 or 400013"
                className="h-10 min-w-0 flex-1 rounded-xl border border-hairline bg-surface px-3.5 font-mono text-base text-ink placeholder:text-muted focus:border-ink focus:outline-none sm:text-xs"
              />
              <button
                type="submit"
                disabled={checkingPin}
                className="shrink-0 rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90"
              >
                {checkingPin ? 'Checking…' : 'Check'}
              </button>
            </form>
            {pinStatus && (
              <div className="mt-3 space-y-1 border-t border-hairline pt-2.5 text-xs">
                {pinStatus.serviceable ? (
                  <>
                    <p className="font-medium text-sage">
                      {pinStatus.carrier} · Standard: {pinStatus.standardEta} · Express:{' '}
                      {pinStatus.expressEta}
                    </p>
                    <p className="text-muted">
                      {product.codEligible && pinStatus.codAvailable && price <= settings.codMaxOrder
                        ? `Cash on Delivery available (+${formatINR(settings.codFee)} COD fee).`
                        : 'Prepaid UPI / Card / Netbanking required for this order.'}
                    </p>
                  </>
                ) : (
                  <p className="text-red-600">{pinStatus.message}</p>
                )}
              </div>
            )}
          </div>

          {/* Trust & Policy Guarantees */}
          <div className="grid grid-cols-1 gap-3 border-t border-hairline pt-5 text-xs text-muted sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-bronze" />
              Free insured shipping above {formatINR(settings.freeShippingThreshold)}
            </div>
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-bronze" />
              {product.returnWindowDays}-day doorstep return window
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-bronze" />
              {product.warranty}
            </div>
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-bronze" />
              GSTIN B2B invoice supported
            </div>
          </div>
        </div>
      </div>

      {/* Frequently Bought Together + Comparison Table */}
      {bundlePartner && (() => {
        const partnerVariant =
          bundlePartner.variants.find((v) => v.availableStock > 0) ?? bundlePartner.variants[0]
        if (!partnerVariant || availableStock <= 0 || !selectedVariant) return null
        const combinedPrice = price + (bundleIncluded ? partnerVariant.price : 0)
        return (
          <section className="rounded-2xl border border-hairline bg-surface p-4 sm:rounded-3xl sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-bronze uppercase">
                  Complete Studio Pairing
                </p>
                <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">
                  Frequently Bought Together
                </h2>
              </div>
              {combinedPrice >= 2999 && (
                <span className="rounded-full bg-sage/10 px-3 py-1 font-mono text-[11px] font-medium text-sage">
                  Eligible for NEXA10 (10% off at checkout)
                </span>
              )}
            </div>
            <div className="mt-5 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-8">
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas p-3.5 text-xs">
                  <div className="flex min-w-0 items-center gap-3">
                    <Check className="h-4 w-4 shrink-0 text-sage" />
                    <span className="line-clamp-2 font-medium text-ink sm:truncate">
                      This item: {product.title} ({selectedVariant.optionColor || selectedVariant.title})
                    </span>
                  </div>
                  <span className="shrink-0 font-mono font-semibold text-ink">{formatINR(price)}</span>
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas p-3.5 text-xs hover:border-ink/40">
                  <span className="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={bundleIncluded}
                      onChange={(e) => setBundleIncluded(e.target.checked)}
                    />
                    <span className="line-clamp-2 font-medium text-ink sm:truncate">
                      Pair with: {bundlePartner.title} ({partnerVariant.optionColor || 'Standard'})
                    </span>
                  </span>
                  <span className="shrink-0 font-mono font-semibold text-ink">
                    {formatINR(partnerVariant.price)}
                  </span>
                </label>
              </div>
              <div className="flex flex-col justify-center rounded-2xl border border-hairline bg-stone-soft/60 p-4 sm:p-5 lg:col-span-4">
                <p className="text-xs text-muted">Pairing Total (Incl. GST)</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                  {formatINR(combinedPrice)}
                </p>
                <button
                  type="button"
                  disabled={addingBundle}
                  onClick={async () => {
                    setAddingBundle(true)
                    try {
                      await addToCart(selectedVariant.id, 1, !bundleIncluded)
                      if (bundleIncluded) {
                        await addToCart(partnerVariant.id, 1, true)
                      }
                    } finally {
                      setAddingBundle(false)
                    }
                  }}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3 text-xs font-medium text-canvas transition hover:opacity-90 disabled:opacity-50"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  {addingBundle
                    ? 'Adding Bundle…'
                    : bundleIncluded
                      ? 'Add Both to Bag'
                      : 'Add Selected to Bag'}
                </button>
              </div>
            </div>
          </section>
        )
      })()}

      {/* Why NexaStore vs Generic Imports */}
      <section className="rounded-2xl border border-hairline bg-surface p-4 sm:rounded-3xl sm:p-8">
        <div className="mb-5">
          <p className="font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
            Built for Indian Workspaces
          </p>
          <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">
            Why NexaStore vs. Generic Imports
          </h2>
        </div>
        <div className="space-y-3 sm:hidden">
          {[
            ['B2B GST Tax Invoice', 'Automated CGST/SGST/IGST PDF with GSTIN', 'Manual follow-up or missing HSN'],
            ['Warranty & Service', '1-Year Direct Bengaluru Pickup & Swap', 'Unclear overseas return shipping'],
            ['Indian Power & Surge Safety', 'BIS certified · 110–240V surge tested', 'Unverified regional adapters'],
            ['Dispatch & Packaging', 'Same-day insured dispatch before 2 PM IST', 'Slow third-party drop-shipping'],
          ].map(([feat, ours, theirs]) => (
            <div key={feat} className="rounded-xl border border-hairline bg-canvas p-3.5 text-xs">
              <p className="font-medium text-ink">{feat}</p>
              <p className="mt-1.5 flex items-start gap-1.5 font-medium text-sage">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>NexaStore: {ours}</span>
              </p>
              <p className="mt-1 flex items-start gap-1.5 text-muted">
                <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted/70" />
                <span>Generic: {theirs}</span>
              </p>
            </div>
          ))}
        </div>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead>
              <tr className="border-b border-hairline font-mono text-[10px] tracking-wider text-muted uppercase">
                <th className="py-2.5 pr-4">Engineering &amp; Care</th>
                <th className="py-2.5 px-4 text-ink">NexaStore Studio</th>
                <th className="py-2.5 pl-4 text-muted">Generic Marketplace Sellers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {[
                ['B2B GST Tax Invoice', 'Automated CGST/SGST/IGST PDF with GSTIN', 'Manual follow-up or missing HSN'],
                ['Warranty & Service', '1-Year Direct Bengaluru Pickup & Swap', 'Unclear overseas return shipping'],
                ['Indian Power & Surge Safety', 'BIS certified · 110–240V surge tested', 'Unverified regional adapters'],
                ['Dispatch & Packaging', 'Same-day insured dispatch before 2 PM IST', 'Slow third-party drop-shipping'],
              ].map(([feat, ours, theirs]) => (
                <tr key={feat}>
                  <td className="py-3 pr-4 font-medium text-ink">{feat}</td>
                  <td className="py-3 px-4 font-medium text-sage">
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      {ours}
                    </span>
                  </td>
                  <td className="py-3 pl-4 text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <X className="h-3.5 w-3.5 shrink-0 text-muted/70" />
                      {theirs}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Editorial Overview & Technical Specifications */}
      <div className="grid grid-cols-1 gap-10 border-t border-hairline pt-12 lg:grid-cols-12 lg:gap-12 lg:pt-14">
        <div className="lg:col-span-6">
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
            Craft & Engineering
          </p>
          <h2 className="mt-2 font-display text-3xl text-ink">Designed to endure daily ritual.</h2>
          <p className="mt-4 text-sm leading-relaxed text-muted">{product.description}</p>
        </div>
        <div className="lg:col-span-6">
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
            Technical Specifications
          </p>
          <dl className="mt-4 divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {product.specs.map((spec) => (
              <div key={spec.label} className="grid grid-cols-1 gap-1 px-4 py-3 text-xs sm:grid-cols-3 sm:gap-4 sm:px-5 sm:py-3.5">
                <dt className="font-medium text-muted">{spec.label}</dt>
                <dd className="break-words text-ink sm:col-span-2">{spec.value}</dd>
              </div>
            ))}
            <div className="grid grid-cols-1 gap-1 px-4 py-3 text-xs sm:grid-cols-3 sm:gap-4 sm:px-5 sm:py-3.5">
              <dt className="font-medium text-muted">HSN / GST Slab</dt>
              <dd className="break-words font-mono text-ink sm:col-span-2">
                HSN {product.hsnCode} · {product.gstRate}% GST
              </dd>
            </div>
          </dl>

          <div className="mt-4 rounded-2xl border border-hairline bg-surface">
            <button
              type="button"
              onClick={() => setMetrologyOpen((v) => !v)}
              aria-expanded={metrologyOpen}
              className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left text-xs font-medium text-ink sm:px-5"
            >
              <span>Legal Metrology &amp; Importer / Manufacturer Details</span>
              <span className="shrink-0 font-mono text-muted">{metrologyOpen ? '−' : '+'}</span>
            </button>
            {metrologyOpen && (
              <dl className="divide-y divide-hairline border-t border-hairline text-xs">
                <div className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4 sm:px-5">
                  <dt className="text-muted">MRP (Incl. of all taxes)</dt>
                  <dd className="font-mono text-ink sm:col-span-2">
                    {formatINR(compareAt ?? price)}
                  </dd>
                </div>
                <div className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4 sm:px-5">
                  <dt className="text-muted">Net Quantity</dt>
                  <dd className="text-ink sm:col-span-2">{product.legalMetrology.netQuantity}</dd>
                </div>
                <div className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4 sm:px-5">
                  <dt className="text-muted">Country of Origin</dt>
                  <dd className="text-ink sm:col-span-2">{product.legalMetrology.countryOfOrigin}</dd>
                </div>
                <div className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4 sm:px-5">
                  <dt className="text-muted">Marketed / Imported By</dt>
                  <dd className="break-words text-ink sm:col-span-2">
                    {product.legalMetrology.manufacturerName},{' '}
                    {product.legalMetrology.manufacturerAddress}
                  </dd>
                </div>
                <div className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4 sm:px-5">
                  <dt className="text-muted">Consumer Care</dt>
                  <dd className="break-words text-ink sm:col-span-2">{product.legalMetrology.customerCare}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      </div>

      {/* Verified Reviews & Write Review */}
      <section id="reviews" className="border-t border-hairline pt-12 sm:pt-14">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
                  Verified Feedback
                </p>
                <h2 className="mt-1 font-display text-3xl text-ink">
                  Customer Impressions ({reviews.length})
                </h2>
              </div>
              {product.reviewCount > 0 && (
                <div className="text-right">
                  <p className="font-mono text-2xl font-semibold text-ink">
                    {product.averageRating.toFixed(1)} / 5
                  </p>
                  <p className="text-[11px] text-muted">Average Rating</p>
                </div>
              )}
            </div>

            {reviews.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-hairline p-8 text-center text-xs text-muted">
                No approved reviews yet. Be the first owner to share your impressions.
              </div>
            ) : (
              (() => {
                const counts = [5, 4, 3, 2, 1].map((star) => ({
                  star,
                  count: reviews.filter((r) => r.rating === star).length,
                }))
                const filteredReviews = reviews.filter((r) => {
                  if (reviewFilter === 'verified') return r.isVerifiedPurchase
                  if (reviewFilter === 'photos') return Boolean(r.photoUrls && r.photoUrls.length > 0)
                  return true
                })
                return (
                  <div className="mt-6 space-y-5">
                    <div className="rounded-2xl border border-hairline bg-surface p-4 text-xs">
                      <div className="space-y-1.5">
                        {counts.map(({ star, count }) => {
                          const pct = Math.round((count / Math.max(1, reviews.length)) * 100)
                          return (
                            <div key={star} className="flex items-center gap-3">
                              <span className="w-8 font-mono text-ink">{star}★</span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-soft">
                                <div
                                  className="h-full rounded-full bg-bronze"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-8 text-right font-mono text-muted">{count}</span>
                            </div>
                          )
                        })}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-3">
                        {[
                          { id: 'all' as const, label: `All (${reviews.length})` },
                          {
                            id: 'verified' as const,
                            label: `Verified Purchases (${reviews.filter((r) => r.isVerifiedPurchase).length})`,
                          },
                          {
                            id: 'photos' as const,
                            label: `With Photos (${reviews.filter((r) => (r.photoUrls?.length ?? 0) > 0).length})`,
                          },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setReviewFilter(f.id)}
                            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                              reviewFilter === f.id
                                ? 'bg-ink text-canvas'
                                : 'border border-hairline bg-canvas text-muted hover:text-ink'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {filteredReviews.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-hairline p-6 text-center text-xs text-muted">
                        No reviews match this filter yet.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {filteredReviews.map((r) => (
                  <article
                    key={r.id}
                    className="rounded-2xl border border-hairline bg-surface p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${
                              i < r.rating ? 'fill-bronze text-bronze' : 'text-hairline'
                            }`}
                          />
                        ))}
                        <span className="ml-2 text-xs font-semibold text-ink">{r.title}</span>
                      </div>
                      {r.isVerifiedPurchase && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sage/10 px-2.5 py-0.5 text-[10px] font-medium text-sage">
                          <Check className="h-3 w-3" />
                          Verified Purchase
                        </span>
                      )}
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-muted">{r.body}</p>
                    {r.photoUrls && r.photoUrls.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {r.photoUrls.map((url, idx) => (
                          <a
                            key={`${r.id}-img-${idx}`}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative block h-14 w-14 overflow-hidden rounded-lg border border-hairline bg-stone-soft"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="Customer review photo" className="h-full w-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[11px] text-muted">
                        {r.authorName} ·{' '}
                        {new Date(r.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                      <button
                        type="button"
                        disabled={Boolean(votedReviews[r.id])}
                        onClick={() => void handleHelpfulVote(r.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-[11px] text-muted hover:border-ink hover:text-ink disabled:opacity-60"
                      >
                        <ThumbsUp className="h-3 w-3" />
                        Helpful ({r.helpfulCount ?? 0})
                      </button>
                    </div>
                  </article>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()
            )}
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
              <h3 className="font-display text-2xl text-ink">Write a Review</h3>
              <p className="mt-1 text-xs text-muted">
                Verified-purchase badges are automatically assigned if you ordered this object.
              </p>
              <form onSubmit={handleReviewSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-ink">Rating</label>
                  <div className="mt-2 flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setReviewRating(n)}
                        className="rounded-lg border border-hairline p-2 hover:border-bronze"
                        aria-label={`Rate ${n} stars`}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            n <= reviewRating ? 'fill-bronze text-bronze' : 'text-muted'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="review-title" className="block text-xs font-medium text-ink">
                    Headline
                  </label>
                  <input
                    id="review-title"
                    required
                    minLength={3}
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Sum up your experience"
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="review-body" className="block text-xs font-medium text-ink">
                    Review
                  </label>
                  <textarea
                    id="review-body"
                    required
                    minLength={10}
                    rows={4}
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="Share build quality, acoustics, comfort, or delivery impressions..."
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="review-photos" className="block text-xs font-medium text-ink">
                    Setup Photo URLs (Optional, max 3)
                  </label>
                  <input
                    id="review-photos"
                    value={reviewPhotosRaw}
                    onChange={(e) => setReviewPhotosRaw(e.target.value)}
                    placeholder="https://... (comma-separated)"
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="w-full rounded-full bg-ink py-2.5 text-xs font-medium text-canvas transition hover:opacity-90 disabled:opacity-50"
                >
                  {submittingReview ? 'Submitting…' : 'Submit Review for Moderation'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Customer Q&A */}
      <section id="qa" className="border-t border-hairline pt-12 sm:pt-14">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Pre-Purchase Guidance
            </p>
            <h2 className="mt-1 font-display text-3xl text-ink">
              Questions &amp; Answers ({questions.length})
            </h2>
            {questions.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-hairline p-6 text-xs text-muted">
                No published questions yet. Ask our hardware team about compatibility, ports, or warranty.
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {questions.map((q) => (
                  <div key={q.id} className="rounded-2xl border border-hairline bg-surface p-4 text-xs sm:p-5">
                    <p className="font-semibold text-ink">Q: {q.question}</p>
                    {q.answer && (
                      <p className="mt-2 leading-relaxed text-muted">
                        <strong className="text-ink">A:</strong> {q.answer}
                      </p>
                    )}
                    <p className="mt-2 font-mono text-[10px] text-muted">
                      Asked by {q.authorName} · Answered by {q.answeredBy}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-bronze" />
                <h3 className="font-display text-2xl text-ink">Ask a Question</h3>
              </div>
              <form onSubmit={handleQuestionSubmit} className="mt-4 space-y-3">
                <input
                  required
                  value={qaName}
                  onChange={(e) => setQaName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                />
                <input
                  type="email"
                  value={qaEmail}
                  onChange={(e) => setQaEmail(e.target.value)}
                  placeholder="Email (optional, for reply notification)"
                  className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                />
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={qaQuestion}
                  onChange={(e) => setQaQuestion(e.target.value)}
                  placeholder="Does this support multipoint Bluetooth or MacBook 140W charging?"
                  className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-xs"
                />
                <button
                  type="submit"
                  disabled={submittingQa}
                  className="w-full rounded-full border border-ink bg-canvas py-2.5 text-xs font-medium text-ink transition hover:bg-ink hover:text-canvas disabled:opacity-50"
                >
                  {submittingQa ? 'Sending…' : 'Submit Question'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Mobile Buy Bar */}
      <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-canvas/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-lg backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-ink">
              {selectedVariant?.optionColor || selectedVariant?.title || product.title}
            </p>
            <p className="font-mono text-sm font-semibold tabular-nums text-ink">
              {formatINR(price)}
            </p>
          </div>
          <button
            type="button"
            disabled={availableStock > 0 && adding}
            onClick={() => {
              if (availableStock <= 0) {
                document.getElementById('back-in-stock-form')?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                })
                return
              }
              void handleAddToCart(false)
            }}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 text-xs font-medium text-canvas transition hover:opacity-90 disabled:opacity-45"
          >
            {availableStock <= 0 ? (
              <BellRing className="h-3.5 w-3.5" />
            ) : (
              <ShoppingBag className="h-3.5 w-3.5" />
            )}
            {availableStock <= 0 ? 'Notify Me' : adding ? 'Adding…' : 'Add to Bag'}
          </button>
        </div>
      </div>
    </div>
  )
}
