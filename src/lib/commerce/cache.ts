import 'server-only'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { findBySlug, getPayloadClient } from '@/lib/payload'
import { CACHE_TAGS } from '@/hooks/revalidate'
import { DEFAULT_STORE_PRICING_CONFIG, type StorePricingConfig } from './pricing'

const CACHE_REVALIDATE_SECONDS = 300

function isProductionBuildPhase(): boolean {
  return process.env.NEXT_PHASE === 'phase-production-build'
}

async function withBuildFallback<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (isProductionBuildPhase()) {
      return fallback
    }
    throw err
  }
}

export interface SerializedMedia {
  id: string
  url: string
  alt: string
  width: number
  height: number
}

export interface SerializedCategory {
  id: string
  name: string
  slug: string
  description: string
  image: SerializedMedia | null
  seoTitle?: string
  seoDescription?: string
}

export interface SerializedBrand {
  id: string
  name: string
  slug: string
  description: string
}

export interface SerializedCollection {
  id: string
  name: string
  slug: string
  tagline: string
  description: string
  isFeatured: boolean
  image: SerializedMedia | null
  seoTitle?: string
  seoDescription?: string
}

export interface SerializedVariant {
  id: string
  productId: string
  title: string
  sku: string
  optionColor: string
  colorHex: string
  optionEdition: string
  price: number
  compareAtPrice: number | null
  stock: number
  reservedStock: number
  availableStock: number
  lowStockThreshold: number
  weightGrams: number
  image: SerializedMedia | null
  isActive: boolean
}

export interface SerializedProduct {
  id: string
  title: string
  slug: string
  shortDescription: string
  description: string
  status: 'draft' | 'active' | 'archived'
  category: SerializedCategory | null
  brand: SerializedBrand | null
  collections: Array<{ id: string; name: string; slug: string }>
  hsnCode: string
  gstRate: number
  codEligible: boolean
  isFeatured: boolean
  isNewArrival: boolean
  isBestSeller: boolean
  basePrice: number
  compareAtPrice: number | null
  totalStock: number
  averageRating: number
  reviewCount: number
  warranty: string
  returnWindowDays: number
  tags: string[]
  images: Array<{ media: SerializedMedia; alt: string; variantSku?: string; isPrimary: boolean }>
  primaryImage: SerializedMedia | null
  specs: Array<{ label: string; value: string }>
  legalMetrology: {
    countryOfOrigin: string
    manufacturerName: string
    manufacturerAddress: string
    netQuantity: string
    customerCare: string
  }
  variants: SerializedVariant[]
  seoTitle?: string
  seoDescription?: string
  createdAt: string
}

export interface ProductCardItem {
  id: string
  title: string
  slug: string
  shortDescription: string
  codEligible: boolean
  keySpecs: string[]
  isNewArrival: boolean
  isBestSeller: boolean
  basePrice: number
  compareAtPrice: number | null
  totalStock: number
  averageRating: number
  reviewCount: number
  brand: { name: string } | null
  category: { name: string } | null
  primaryImage: SerializedMedia | null
  variants: Array<{
    id: string
    availableStock: number
    optionColor: string
    colorHex: string
    price: number
    compareAtPrice: number | null
  }>
}

export function toProductCardItem(product: SerializedProduct): ProductCardItem {
  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    shortDescription: product.shortDescription,
    codEligible: product.codEligible,
    keySpecs: product.specs
      .slice(0, 2)
      .map((s) => (s.value.length <= 12 && s.label ? `${s.label}: ${s.value}` : s.value))
      .filter(Boolean),
    isNewArrival: product.isNewArrival,
    isBestSeller: product.isBestSeller,
    basePrice: product.basePrice,
    compareAtPrice: product.compareAtPrice,
    totalStock: product.totalStock,
    averageRating: product.averageRating,
    reviewCount: product.reviewCount,
    brand: product.brand ? { name: product.brand.name } : null,
    category: product.category ? { name: product.category.name } : null,
    primaryImage: product.primaryImage,
    variants: product.variants.map((v) => ({
      id: v.id,
      availableStock: v.availableStock,
      optionColor: v.optionColor,
      colorHex: v.colorHex,
      price: v.price,
      compareAtPrice: v.compareAtPrice,
    })),
  }
}

export interface SerializedReview {
  id: string
  productId: string
  authorName: string
  rating: number
  title: string
  body: string
  isVerifiedPurchase: boolean
  helpfulCount: number
  photoUrls: string[]
  createdAt: string
}

export interface SerializedStoreSettings extends StorePricingConfig {
  storeName: string
  tagline: string
  supportEmail: string
  supportPhone: string
  warehouseCity: string
  warehouseAddress: string
  storeGstin: string
  currency: string
  currencySymbol: string
  reservationTtlMinutes: number
  allowGuestCheckout: boolean
  restoreInventoryOnRefund: boolean
}

export interface SerializedHomeContent {
  announcementBarText: string
  heroEyebrow: string
  heroHeadline: string
  heroSubheadline: string
  heroCtaLabel: string
  heroCtaHref: string
  heroSecondaryCtaLabel: string
  heroSecondaryCtaHref: string
  heroImage: SerializedMedia | null
  promoEyebrow: string
  promoTitle: string
  promoBody: string
  promoCodeHighlight: string
  promoCtaLabel: string
  promoCtaHref: string
  promoImage: SerializedMedia | null
  testimonials: Array<{
    id: string
    quote: string
    author: string
    city: string
    role: string
    verifiedProduct: string
  }>
  faqs: Array<{
    id: string
    category: string
    question: string
    answer: string
  }>
}

export interface SerializedPage {
  id: string
  title: string
  slug: string
  pageType: 'policy' | 'informational'
  summary: string
  lastUpdatedLabel: string
  sections: Array<{ id: string; heading: string; body: string }>
  seoTitle?: string
  seoDescription?: string
}

export function serializeMedia(raw: unknown): SerializedMedia | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  if (typeof m.url !== 'string' || !m.url) return null

  let url = m.url
  const updatedPart =
    typeof m.updatedAt === 'string' && m.updatedAt
      ? (() => {
          const ts = Date.parse(m.updatedAt)
          return Number.isFinite(ts) ? String(ts) : m.updatedAt
        })()
      : ''
  const sizePart =
    typeof m.filesize === 'number' && m.filesize > 0 ? String(m.filesize) : ''
  const rev = [updatedPart, sizePart].filter(Boolean).join('-')

  if (rev && url.startsWith('/') && !/[?&]v=/.test(url)) {
    url = `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(rev)}`
  }

  return {
    id: String(m.id ?? ''),
    url,
    alt: typeof m.alt === 'string' && m.alt ? m.alt : 'NexaStore product photograph',
    width: typeof m.width === 'number' && m.width > 0 ? m.width : 1024,
    height: typeof m.height === 'number' && m.height > 0 ? m.height : 1024,
  }
}

function serializeVariant(raw: Record<string, unknown>): SerializedVariant {
  const stock = Number(raw.stock ?? 0)
  const reserved = Number(raw.reservedStock ?? 0)
  const prod = raw.product
  const productId =
    typeof prod === 'string' || typeof prod === 'number'
      ? String(prod)
      : prod && typeof prod === 'object' && 'id' in prod
        ? String((prod as { id: unknown }).id)
        : ''

  return {
    id: String(raw.id),
    productId,
    title: String(raw.title ?? ''),
    sku: String(raw.sku ?? ''),
    optionColor: String(raw.optionColor ?? ''),
    colorHex: String(raw.colorHex ?? '#1C1B1A'),
    optionEdition: String(raw.optionEdition ?? 'Standard'),
    price: Number(raw.price ?? 0),
    compareAtPrice:
      typeof raw.compareAtPrice === 'number' && raw.compareAtPrice > 0
        ? raw.compareAtPrice
        : null,
    stock,
    reservedStock: reserved,
    availableStock: Math.max(0, stock - reserved),
    lowStockThreshold: Number(raw.lowStockThreshold ?? 5),
    weightGrams: Number(raw.weightGrams ?? 350),
    image: serializeMedia(raw.image),
    isActive: raw.isActive !== false,
  }
}

function serializeProduct(
  raw: Record<string, unknown>,
  variants: SerializedVariant[],
): SerializedProduct {
  const catRaw = raw.category && typeof raw.category === 'object' ? (raw.category as Record<string, unknown>) : null
  const brandRaw = raw.brand && typeof raw.brand === 'object' ? (raw.brand as Record<string, unknown>) : null
  const colArray = Array.isArray(raw.collections) ? raw.collections : []
  const imagesRaw = Array.isArray(raw.images) ? raw.images : []

  const images = imagesRaw
    .map((entry) => {
      const e = entry as Record<string, unknown>
      const media = serializeMedia(e.image)
      if (!media) return null
      return {
        media,
        alt: (typeof e.alt === 'string' && e.alt) || media.alt,
        variantSku: typeof e.variantSku === 'string' ? e.variantSku : undefined,
        isPrimary: Boolean(e.isPrimary),
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  const primaryImage =
    images.find((i) => i.isPrimary)?.media ??
    images[0]?.media ??
    variants.find((v) => v.image)?.image ??
    null

  const activeVariants = variants.filter((v) => v.isActive)
  const computedBasePrice =
    activeVariants.length > 0
      ? Math.min(...activeVariants.map((v) => v.price))
      : Number(raw.basePrice ?? 0)
  const computedCompareAt =
    activeVariants.length > 0
      ? activeVariants.reduce<number | null>(
          (max, v) =>
            v.compareAtPrice && v.compareAtPrice > (max ?? 0) ? v.compareAtPrice : max,
          null,
        )
      : typeof raw.compareAtPrice === 'number'
        ? raw.compareAtPrice
        : null
  const computedStock =
    activeVariants.length > 0
      ? activeVariants.reduce((s, v) => s + v.availableStock, 0)
      : Number(raw.totalStock ?? 0)

  return {
    id: String(raw.id),
    title: String(raw.title ?? ''),
    slug: String(raw.slug ?? ''),
    shortDescription: String(raw.shortDescription ?? ''),
    description: String(raw.description ?? ''),
    status: (raw.status as 'draft' | 'active' | 'archived') ?? 'active',
    category: catRaw
      ? {
          id: String(catRaw.id ?? ''),
          name: String(catRaw.name ?? ''),
          slug: String(catRaw.slug ?? ''),
          description: String(catRaw.description ?? ''),
          image: serializeMedia(catRaw.image),
        }
      : null,
    brand: brandRaw
      ? {
          id: String(brandRaw.id ?? ''),
          name: String(brandRaw.name ?? ''),
          slug: String(brandRaw.slug ?? ''),
          description: String(brandRaw.description ?? ''),
        }
      : null,
    collections: colArray
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => ({
        id: String(c.id ?? ''),
        name: String(c.name ?? ''),
        slug: String(c.slug ?? ''),
      })),
    hsnCode: String(raw.hsnCode ?? '8518'),
    gstRate: Number(raw.gstRate ?? 18),
    codEligible: raw.codEligible !== false,
    isFeatured: Boolean(raw.isFeatured),
    isNewArrival: Boolean(raw.isNewArrival),
    isBestSeller: Boolean(raw.isBestSeller),
    basePrice: computedBasePrice,
    compareAtPrice: computedCompareAt,
    totalStock: computedStock,
    averageRating: Number(raw.averageRating ?? 0),
    reviewCount: Number(raw.reviewCount ?? 0),
    warranty: String(raw.warranty ?? '1 Year NexaStore India Warranty'),
    returnWindowDays: Number(raw.returnWindowDays ?? 14),
    tags: Array.isArray(raw.productTags)
      ? (raw.productTags as Array<{ tag?: string }>).map((t) => String(t.tag ?? '')).filter(Boolean)
      : [],
    images,
    primaryImage,
    specs: Array.isArray(raw.specs)
      ? (raw.specs as Array<{ label?: string; value?: string }>).map((s) => ({
          label: String(s.label ?? ''),
          value: String(s.value ?? ''),
        }))
      : [],
    legalMetrology: (() => {
      const lm =
        raw.legalMetrology && typeof raw.legalMetrology === 'object'
          ? (raw.legalMetrology as Record<string, unknown>)
          : {}
      return {
        countryOfOrigin:
          typeof lm.countryOfOrigin === 'string' && lm.countryOfOrigin.trim()
            ? lm.countryOfOrigin
            : 'India',
        manufacturerName:
          typeof lm.manufacturerName === 'string' && lm.manufacturerName.trim()
            ? lm.manufacturerName
            : 'NexaStore Retail Pvt. Ltd.',
        manufacturerAddress:
          typeof lm.manufacturerAddress === 'string' && lm.manufacturerAddress.trim()
            ? lm.manufacturerAddress
            : '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
        netQuantity:
          typeof lm.netQuantity === 'string' && lm.netQuantity.trim()
            ? lm.netQuantity
            : '1 Unit',
        customerCare:
          typeof lm.customerCare === 'string' && lm.customerCare.trim()
            ? lm.customerCare
            : 'concierge@nexastore.in · +91 80 4120 8890',
      }
    })(),
    variants: activeVariants,
    seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : undefined,
    seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : undefined,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
  }
}

const DEFAULT_SERIALIZED_STORE_SETTINGS: SerializedStoreSettings = {
  storeName: 'NexaStore',
  tagline: 'Precision Tech & Modern Essentials, Curated for India.',
  supportEmail: 'concierge@nexastore.in',
  supportPhone: '+91 80 4120 8890',
  warehouseCity: 'Bengaluru',
  warehouseState: DEFAULT_STORE_PRICING_CONFIG.warehouseState,
  warehouseAddress: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
  storeGstin: '29AABCN4821K1Z5',
  currency: 'INR',
  currencySymbol: '₹',
  defaultGstRate: DEFAULT_STORE_PRICING_CONFIG.defaultGstRate,
  freeShippingThreshold: DEFAULT_STORE_PRICING_CONFIG.freeShippingThreshold,
  standardShippingFee: DEFAULT_STORE_PRICING_CONFIG.standardShippingFee,
  expressShippingFee: DEFAULT_STORE_PRICING_CONFIG.expressShippingFee,
  standardEtaDays: DEFAULT_STORE_PRICING_CONFIG.standardEtaDays,
  expressEtaDays: DEFAULT_STORE_PRICING_CONFIG.expressEtaDays,
  codEnabled: DEFAULT_STORE_PRICING_CONFIG.codEnabled,
  codFee: DEFAULT_STORE_PRICING_CONFIG.codFee,
  codMinOrder: DEFAULT_STORE_PRICING_CONFIG.codMinOrder,
  codMaxOrder: DEFAULT_STORE_PRICING_CONFIG.codMaxOrder,
  reservationTtlMinutes: 15,
  allowGuestCheckout: true,
  restoreInventoryOnRefund: true,
}

export const getCachedStoreSettings = cache(
  unstable_cache(
    async (): Promise<SerializedStoreSettings> =>
      withBuildFallback(async () => {
        const payload = await getPayloadClient()
        const raw = (await payload.findGlobal({
          slug: 'store-settings',
          overrideAccess: false,
        })) as unknown as Record<string, unknown>

        return {
          storeName: String(raw?.storeName ?? DEFAULT_SERIALIZED_STORE_SETTINGS.storeName),
          tagline: String(raw?.tagline ?? DEFAULT_SERIALIZED_STORE_SETTINGS.tagline),
          supportEmail: String(raw?.supportEmail ?? DEFAULT_SERIALIZED_STORE_SETTINGS.supportEmail),
          supportPhone: String(raw?.supportPhone ?? DEFAULT_SERIALIZED_STORE_SETTINGS.supportPhone),
          warehouseCity: String(raw?.warehouseCity ?? DEFAULT_SERIALIZED_STORE_SETTINGS.warehouseCity),
          warehouseState: String(raw?.warehouseState ?? DEFAULT_SERIALIZED_STORE_SETTINGS.warehouseState),
          warehouseAddress: String(raw?.warehouseAddress ?? DEFAULT_SERIALIZED_STORE_SETTINGS.warehouseAddress),
          storeGstin: String(raw?.storeGstin ?? DEFAULT_SERIALIZED_STORE_SETTINGS.storeGstin),
          currency: String(raw?.currency ?? 'INR'),
          currencySymbol: String(raw?.currencySymbol ?? '₹'),
          defaultGstRate: Number(raw?.defaultGstRate ?? DEFAULT_STORE_PRICING_CONFIG.defaultGstRate),
          freeShippingThreshold: Number(raw?.freeShippingThreshold ?? DEFAULT_STORE_PRICING_CONFIG.freeShippingThreshold),
          standardShippingFee: Number(raw?.standardShippingFee ?? DEFAULT_STORE_PRICING_CONFIG.standardShippingFee),
          expressShippingFee: Number(raw?.expressShippingFee ?? DEFAULT_STORE_PRICING_CONFIG.expressShippingFee),
          standardEtaDays: String(raw?.standardEtaDays ?? DEFAULT_STORE_PRICING_CONFIG.standardEtaDays),
          expressEtaDays: String(raw?.expressEtaDays ?? DEFAULT_STORE_PRICING_CONFIG.expressEtaDays),
          codEnabled: raw?.codEnabled !== false,
          codFee: Number(raw?.codFee ?? DEFAULT_STORE_PRICING_CONFIG.codFee),
          codMinOrder: Number(raw?.codMinOrder ?? DEFAULT_STORE_PRICING_CONFIG.codMinOrder),
          codMaxOrder: Number(raw?.codMaxOrder ?? DEFAULT_STORE_PRICING_CONFIG.codMaxOrder),
          reservationTtlMinutes: Number(raw?.reservationTtlMinutes ?? 15),
          allowGuestCheckout: raw?.allowGuestCheckout !== false,
          restoreInventoryOnRefund: raw?.restoreInventoryOnRefund !== false,
        }
      }, DEFAULT_SERIALIZED_STORE_SETTINGS),
    ['nexastore-v2-store-settings'],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.STORE_SETTINGS] },
  ),
)

const DEFAULT_SERIALIZED_HOME_CONTENT: SerializedHomeContent = {
  announcementBarText:
    'Free insured shipping over ₹2,999 · GST tax invoices · 14-day returns',
  heroEyebrow: 'AUDIO · DESK HARDWARE · POWER',
  heroHeadline: 'Audio, desk, and charging gear built to last.',
  heroSubheadline:
    'ANC headphones, CNC mechanical keyboards, and BIS-certified GaN chargers—shipped from Bengaluru with instant GST invoices and a 1-year warranty.',
  heroCtaLabel: 'Shop All Products',
  heroCtaHref: '/products',
  heroSecondaryCtaLabel: 'Browse Audio',
  heroSecondaryCtaHref: '/categories/audio-acoustics',
  heroImage: null,
  promoEyebrow: 'First-order offer',
  promoTitle: '10% off orders over ₹2,999 with code NEXA10.',
  promoBody:
    'Applies to all audio, desk, charging, and carry hardware. Instant GST tax invoice included at checkout.',
  promoCodeHighlight: 'NEXA10',
  promoCtaLabel: 'Shop Desk Setup',
  promoCtaHref: '/collections/studio-essentials',
  promoImage: null,
  testimonials: [],
  faqs: [],
}

export const getCachedHomeContent = cache(
  unstable_cache(
    async (): Promise<SerializedHomeContent> =>
      withBuildFallback(async () => {
        const payload = await getPayloadClient()
        const raw = (await payload.findGlobal({
          slug: 'home-content',
          depth: 1,
          overrideAccess: false,
        })) as unknown as Record<string, unknown>

        return {
          announcementBarText: String(
            raw?.announcementBarText ?? DEFAULT_SERIALIZED_HOME_CONTENT.announcementBarText,
          ),
          heroEyebrow: String(raw?.heroEyebrow ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroEyebrow),
          heroHeadline: String(raw?.heroHeadline ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroHeadline),
          heroSubheadline: String(
            raw?.heroSubheadline ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroSubheadline,
          ),
          heroCtaLabel: String(raw?.heroCtaLabel ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroCtaLabel),
          heroCtaHref: String(raw?.heroCtaHref ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroCtaHref),
          heroSecondaryCtaLabel: String(
            raw?.heroSecondaryCtaLabel ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroSecondaryCtaLabel,
          ),
          heroSecondaryCtaHref: String(
            raw?.heroSecondaryCtaHref ?? DEFAULT_SERIALIZED_HOME_CONTENT.heroSecondaryCtaHref,
          ),
          heroImage: serializeMedia(raw?.heroImage),
          promoEyebrow: String(raw?.promoEyebrow ?? DEFAULT_SERIALIZED_HOME_CONTENT.promoEyebrow),
          promoTitle: String(raw?.promoTitle ?? DEFAULT_SERIALIZED_HOME_CONTENT.promoTitle),
          promoBody: String(raw?.promoBody ?? ''),
          promoCodeHighlight: String(
            raw?.promoCodeHighlight ?? DEFAULT_SERIALIZED_HOME_CONTENT.promoCodeHighlight,
          ),
          promoCtaLabel: String(
            raw?.promoCtaLabel ?? DEFAULT_SERIALIZED_HOME_CONTENT.promoCtaLabel,
          ),
          promoCtaHref: String(
            raw?.promoCtaHref ?? DEFAULT_SERIALIZED_HOME_CONTENT.promoCtaHref,
          ),
          promoImage: serializeMedia(raw?.promoImage),
          testimonials: Array.isArray(raw?.testimonials)
            ? (raw.testimonials as Array<Record<string, unknown>>).map((t, i) => ({
                id: String(t.id ?? i),
                quote: String(t.quote ?? ''),
                author: String(t.author ?? ''),
                city: String(t.city ?? ''),
                role: String(t.role ?? ''),
                verifiedProduct: String(t.verifiedProduct ?? ''),
              }))
            : [],
          faqs: Array.isArray(raw?.faqs)
            ? (raw.faqs as Array<Record<string, unknown>>).map((f, i) => ({
                id: String(f.id ?? i),
                category: String(f.category ?? 'Orders & Delivery'),
                question: String(f.question ?? ''),
                answer: String(f.answer ?? ''),
              }))
            : [],
        }
      }, DEFAULT_SERIALIZED_HOME_CONTENT),
    ['nexastore-v2-home-content'],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.HOME_CONTENT, CACHE_TAGS.MEDIA] },
  ),
)

export const getCachedCategories = cache(
  unstable_cache(
    async (): Promise<SerializedCategory[]> =>
      withBuildFallback(async () => {
        const payload = await getPayloadClient()
        const res = await payload.find({
          collection: 'categories',
          overrideAccess: false,
          depth: 1,
          limit: 50,
          sort: '_order',
        })
        return (res.docs as unknown as Array<Record<string, unknown>>).map((c) => ({
          id: String(c.id),
          name: String(c.name ?? ''),
          slug: String(c.slug ?? ''),
          description: String(c.description ?? ''),
          image: serializeMedia(c.image),
          seoTitle: typeof c.seoTitle === 'string' ? c.seoTitle : undefined,
          seoDescription: typeof c.seoDescription === 'string' ? c.seoDescription : undefined,
        }))
      }, []),
    ['nexastore-v2-categories-list'],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.CATEGORIES_LIST, CACHE_TAGS.MEDIA] },
  ),
)

export const getCachedBrands = cache(
  unstable_cache(
    async (): Promise<SerializedBrand[]> =>
      withBuildFallback(async () => {
        const payload = await getPayloadClient()
        const res = await payload.find({
          collection: 'brands',
          overrideAccess: false,
          depth: 0,
          limit: 50,
          sort: 'name',
        })
        return (res.docs as unknown as Array<Record<string, unknown>>).map((b) => ({
          id: String(b.id),
          name: String(b.name ?? ''),
          slug: String(b.slug ?? ''),
          description: String(b.description ?? ''),
        }))
      }, []),
    ['nexastore-v2-brands-list'],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.BRANDS_LIST] },
  ),
)

export const getCachedCollections = cache(
  unstable_cache(
    async (): Promise<SerializedCollection[]> =>
      withBuildFallback(async () => {
        const payload = await getPayloadClient()
        const res = await payload.find({
          collection: 'collections',
          overrideAccess: false,
          depth: 1,
          limit: 50,
          sort: '_order',
        })
        return (res.docs as unknown as Array<Record<string, unknown>>).map((c) => ({
          id: String(c.id),
          name: String(c.name ?? ''),
          slug: String(c.slug ?? ''),
          tagline: String(c.tagline ?? ''),
          description: String(c.description ?? ''),
          isFeatured: Boolean(c.isFeatured),
          image: serializeMedia(c.image),
          seoTitle: typeof c.seoTitle === 'string' ? c.seoTitle : undefined,
          seoDescription: typeof c.seoDescription === 'string' ? c.seoDescription : undefined,
        }))
      }, []),
    ['nexastore-v2-collections-list'],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.COLLECTIONS_LIST, CACHE_TAGS.MEDIA] },
  ),
)

export const getCachedActiveProducts = cache(
  unstable_cache(
    async (): Promise<SerializedProduct[]> =>
      withBuildFallback(async () => {
        const payload = await getPayloadClient()
        const [prodRes, varRes] = await Promise.all([
          payload.find({
            collection: 'products',
            overrideAccess: false,
            depth: 1,
            limit: 100,
            sort: '-createdAt',
          }),
          payload.find({
            collection: 'product-variants',
            overrideAccess: false,
            depth: 1,
            limit: 300,
          }),
        ])

        const variantsByProduct = new Map<string, SerializedVariant[]>()
        for (const rawVar of varRes.docs as unknown as Array<Record<string, unknown>>) {
          const v = serializeVariant(rawVar)
          if (!variantsByProduct.has(v.productId)) variantsByProduct.set(v.productId, [])
          variantsByProduct.get(v.productId)!.push(v)
        }

        return (prodRes.docs as unknown as Array<Record<string, unknown>>).map((raw) =>
          serializeProduct(raw, variantsByProduct.get(String(raw.id)) ?? []),
        )
      }, []),
    ['nexastore-v2-active-products'],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.PRODUCTS_LIST, CACHE_TAGS.MEDIA] },
  ),
)

export function getCachedProductBySlug(slug: string) {
  return unstable_cache(
    async (): Promise<{
      product: SerializedProduct
      reviews: SerializedReview[]
      related: SerializedProduct[]
    } | null> =>
      withBuildFallback(async () => {
        const raw = (await findBySlug('products', slug, { depth: 1 })) as unknown as Record<
          string,
          unknown
        > | null
        if (!raw) return null

        const payload = await getPayloadClient()
        const productId = String(raw.id)
        const [varRes, revRes, allProducts] = await Promise.all([
          payload.find({
            collection: 'product-variants',
            overrideAccess: false,
            where: { product: { equals: productId } },
            depth: 1,
            limit: 50,
          }),
          payload.find({
            collection: 'reviews',
            overrideAccess: false,
            where: {
              and: [
                { product: { equals: productId } },
                { status: { equals: 'approved' } },
              ],
            },
            sort: '-createdAt',
            limit: 50,
            depth: 0,
          }),
          getCachedActiveProducts(),
        ])

        const variants = (varRes.docs as unknown as Array<Record<string, unknown>>).map(
          serializeVariant,
        )
        const product = serializeProduct(raw, variants)
        const reviews: SerializedReview[] = (
          revRes.docs as unknown as Array<Record<string, unknown>>
        ).map((r) => ({
          id: String(r.id),
          productId,
          authorName: String(r.authorName ?? 'Verified Customer'),
          rating: Number(r.rating ?? 5),
          title: String(r.title ?? ''),
          body: String(r.body ?? ''),
          isVerifiedPurchase: Boolean(r.isVerifiedPurchase),
          helpfulCount: Number(r.helpfulCount ?? 0),
          photoUrls: Array.isArray(r.photoUrls)
            ? (r.photoUrls as Array<{ url?: string }>)
                .map((p) => String(p?.url ?? '').trim())
                .filter(Boolean)
            : [],
          createdAt: String(r.createdAt ?? new Date().toISOString()),
        }))

        const related = allProducts
          .filter((p) => p.id !== product.id)
          .sort((a, b) => {
            const aSame = a.category?.id === product.category?.id ? 1 : 0
            const bSame = b.category?.id === product.category?.id ? 1 : 0
            return bSame - aSame
          })
          .slice(0, 4)

        return { product, reviews, related }
      }, null),
    ['nexastore-v2-product-by-slug', slug],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.product(slug), CACHE_TAGS.PRODUCTS_LIST, CACHE_TAGS.MEDIA] },
  )()
}

export function getCachedCategoryBySlug(slug: string) {
  return unstable_cache(
    async (): Promise<SerializedCategory | null> =>
      withBuildFallback(async () => {
        const raw = (await findBySlug('categories', slug, { depth: 1 })) as unknown as Record<
          string,
          unknown
        > | null
        if (!raw) return null
        return {
          id: String(raw.id),
          name: String(raw.name ?? ''),
          slug: String(raw.slug ?? ''),
          description: String(raw.description ?? ''),
          image: serializeMedia(raw.image),
          seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : undefined,
          seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : undefined,
        }
      }, null),
    ['nexastore-v2-category-by-slug', slug],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.category(slug), CACHE_TAGS.CATEGORIES_LIST, CACHE_TAGS.MEDIA] },
  )()
}

export function getCachedCollectionBySlug(slug: string) {
  return unstable_cache(
    async (): Promise<SerializedCollection | null> =>
      withBuildFallback(async () => {
        const raw = (await findBySlug('collections', slug, { depth: 1 })) as unknown as Record<
          string,
          unknown
        > | null
        if (!raw) return null
        return {
          id: String(raw.id),
          name: String(raw.name ?? ''),
          slug: String(raw.slug ?? ''),
          tagline: String(raw.tagline ?? ''),
          description: String(raw.description ?? ''),
          isFeatured: Boolean(raw.isFeatured),
          image: serializeMedia(raw.image),
          seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : undefined,
          seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : undefined,
        }
      }, null),
    ['nexastore-v2-collection-by-slug', slug],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.collection(slug), CACHE_TAGS.COLLECTIONS_LIST, CACHE_TAGS.MEDIA] },
  )()
}

export function getCachedPageBySlug(slug: string) {
  return unstable_cache(
    async (): Promise<SerializedPage | null> =>
      withBuildFallback(async () => {
        const raw = (await findBySlug('pages', slug, { depth: 0 })) as unknown as Record<
          string,
          unknown
        > | null
        if (!raw) return null
        return {
          id: String(raw.id),
          title: String(raw.title ?? ''),
          slug: String(raw.slug ?? ''),
          pageType: (raw.pageType as 'policy' | 'informational') ?? 'policy',
          summary: String(raw.summary ?? ''),
          lastUpdatedLabel: String(raw.lastUpdatedLabel ?? 'April 2026'),
          sections: Array.isArray(raw.sections)
            ? (raw.sections as Array<Record<string, unknown>>).map((s, idx) => ({
                id: String(s.id ?? idx),
                heading: String(s.heading ?? ''),
                body: String(s.body ?? ''),
              }))
            : [],
          seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : undefined,
          seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : undefined,
        }
      }, null),
    ['nexastore-v2-page-by-slug', slug],
    { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.page(slug), CACHE_TAGS.PAGES_LIST] },
  )()
}

export const getCachedPublishedPages = unstable_cache(
  async (): Promise<SerializedPage[]> =>
    withBuildFallback(async () => {
      const payload = await getPayloadClient()
      const res = await payload.find({
        collection: 'pages',
        overrideAccess: false,
        limit: 50,
        depth: 0,
      })
      return (res.docs as unknown as Array<Record<string, unknown>>).map((raw) => ({
        id: String(raw.id),
        title: String(raw.title ?? ''),
        slug: String(raw.slug ?? ''),
        pageType: (raw.pageType as 'policy' | 'informational') ?? 'policy',
        summary: String(raw.summary ?? ''),
        lastUpdatedLabel: String(raw.lastUpdatedLabel ?? 'April 2026'),
        sections: Array.isArray(raw.sections)
          ? (raw.sections as Array<Record<string, unknown>>).map((s, idx) => ({
              id: String(s.id ?? idx),
              heading: String(s.heading ?? ''),
              body: String(s.body ?? ''),
            }))
          : [],
      }))
    }, []),
  ['nexastore-v2-pages-list'],
  { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAGS.PAGES_LIST] },
)
