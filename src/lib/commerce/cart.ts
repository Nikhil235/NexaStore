import 'server-only'
import crypto from 'crypto'
import { cookies } from 'next/headers'
import { getPayloadClient } from '@/lib/payload'
import { extractRelationId } from '@/access/roles'
import { getCachedStoreSettings, serializeMedia } from './cache'
import {
  calculateCheckoutPricing,
  type CheckoutQuoteResult,
  type CouponCandidate,
  type PricedLineInput,
} from './pricing'
import { computeAvailableStock, releaseExpiredReservationsThrottled } from './inventory'

export const CART_SESSION_COOKIE = 'nx-cart-session'
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

export interface HydratedCartItem {
  id: string
  productId: string
  productSlug: string
  productTitle: string
  variantId: string
  variantTitle: string
  sku: string
  optionColor: string
  optionEdition: string
  unitPrice: number
  compareAtPrice: number | null
  quantity: number
  availableStock: number
  codEligible: boolean
  hsnCode: string
  gstRate: number
  weightGrams: number
  categoryId: string | null
  imageUrl: string | null
  imageAlt: string
  availableVariants: Array<{
    id: string
    title: string
    sku: string
    price: number
    availableStock: number
  }>
}

export interface HydratedCart {
  id: string
  sessionId: string
  couponCode: string | null
  itemCount: number
  items: HydratedCartItem[]
  quote: CheckoutQuoteResult
}

export async function getExistingCartSessionId(): Promise<string | null> {
  const cookieStore = await cookies()
  const existing = cookieStore.get(CART_SESSION_COOKIE)?.value
  return existing && existing.length >= 16 ? existing : null
}

export async function getOrCreateCartSessionId(): Promise<string> {
  const existing = await getExistingCartSessionId()
  if (existing) return existing

  const cookieStore = await cookies()
  const next = crypto.randomBytes(18).toString('hex')
  try {
    cookieStore.set(CART_SESSION_COOKIE, next, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: CART_COOKIE_MAX_AGE,
    })
  } catch {
    // Safe in read-only Server Component contexts
  }
  return next
}

export async function findExistingActiveCartRecord(
  userId: string | null,
  sessionId: string | null,
): Promise<Record<string, unknown> | null> {
  if (!userId && !sessionId) return null
  const payload = await getPayloadClient()

  const [byUser, bySession] = await Promise.all([
    userId
      ? payload.find({
          collection: 'carts',
          overrideAccess: true,
          depth: 0,
          limit: 1,
          where: {
            and: [{ user: { equals: userId } }, { status: { equals: 'active' } }],
          },
        })
      : Promise.resolve(null),
    sessionId
      ? payload.find({
          collection: 'carts',
          overrideAccess: true,
          depth: 0,
          limit: 1,
          where: {
            and: [{ sessionId: { equals: sessionId } }, { status: { equals: 'active' } }],
          },
        })
      : Promise.resolve(null),
  ])

  if (byUser?.docs[0]) return byUser.docs[0] as unknown as Record<string, unknown>

  if (bySession?.docs[0]) {
    const guestCart = bySession.docs[0] as unknown as Record<string, unknown>
    if (userId && !guestCart.user) {
      return (await payload.update({
        collection: 'carts',
        id: String(guestCart.id),
        overrideAccess: true,
        depth: 0,
        data: { user: userId },
      })) as unknown as Record<string, unknown>
    }
    return guestCart
  }

  return null
}

export async function findActiveCartRecord(userId: string | null, sessionId: string) {
  const existing = await findExistingActiveCartRecord(userId, sessionId)
  if (existing) return existing

  const payload = await getPayloadClient()
  return (await payload.create({
    collection: 'carts',
    overrideAccess: true,
    data: {
      ...(userId ? { user: userId } : {}),
      sessionId,
      currency: 'INR',
      status: 'active',
      items: [],
    },
  })) as unknown as Record<string, unknown>
}

export async function buildEmptyHydratedCart(
  sessionId: string,
  id = '',
): Promise<HydratedCart> {
  const settings = await getCachedStoreSettings()
  const quote = calculateCheckoutPricing({
    items: [],
    coupon: null,
    config: settings,
  })
  return {
    id,
    sessionId,
    couponCode: null,
    itemCount: 0,
    items: [],
    quote,
  }
}

export async function mergeGuestCartIntoUserCart(userId: string, sessionId: string) {
  const payload = await getPayloadClient()
  const [userCartRes, guestCartRes] = await Promise.all([
    payload.find({
      collection: 'carts',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { and: [{ user: { equals: userId } }, { status: { equals: 'active' } }] },
    }),
    payload.find({
      collection: 'carts',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { and: [{ sessionId: { equals: sessionId } }, { status: { equals: 'active' } }] },
    }),
  ])

  const guestCart = guestCartRes.docs[0] as unknown as Record<string, unknown> | undefined
  const userCart = userCartRes.docs[0] as unknown as Record<string, unknown> | undefined

  if (!guestCart) return
  if (!userCart) {
    await payload.update({
      collection: 'carts',
      id: String(guestCart.id),
      overrideAccess: true,
      depth: 0,
      data: { user: userId },
    })
    return
  }
  if (String(guestCart.id) === String(userCart.id)) return

  const guestItems = Array.isArray(guestCart.items)
    ? (guestCart.items as Array<Record<string, unknown>>)
    : []
  if (guestItems.length === 0) return

  const mergedMap = new Map<
    string,
    { product: string; variant: string; quantity: number; unitPriceSnapshot: number }
  >()
  const existingItems = Array.isArray(userCart.items)
    ? (userCart.items as Array<Record<string, unknown>>)
    : []

  for (const item of [...existingItems, ...guestItems]) {
    const vId = String(extractRelationId(item.variant) ?? '')
    const pId = String(extractRelationId(item.product) ?? '')
    if (!vId || !pId) continue
    const prev = mergedMap.get(vId)
    mergedMap.set(vId, {
      product: pId,
      variant: vId,
      quantity: Math.min(20, (prev?.quantity ?? 0) + Number(item.quantity ?? 1)),
      unitPriceSnapshot: Number(item.unitPriceSnapshot ?? 0),
    })
  }

  await Promise.all([
    payload.update({
      collection: 'carts',
      id: String(userCart.id),
      overrideAccess: true,
      depth: 0,
      data: {
        items: Array.from(mergedMap.values()),
        couponCode: (userCart.couponCode as string) || (guestCart.couponCode as string) || null,
      },
    }),
    payload.update({
      collection: 'carts',
      id: String(guestCart.id),
      overrideAccess: true,
      depth: 0,
      data: { status: 'converted', items: [] },
    }),
  ])
}

export async function loadCouponByCode(code?: string | null): Promise<CouponCandidate | null> {
  const cleaned = code?.trim().toUpperCase()
  if (!cleaned) return null
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'coupons',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { code: { equals: cleaned } },
  })
  const doc = res.docs[0] as unknown as Record<string, unknown> | undefined
  if (!doc) return null

  return {
    code: String(doc.code),
    type: (doc.type as 'percentage' | 'fixed') ?? 'percentage',
    value: Number(doc.value ?? 0),
    maxDiscountAmount: typeof doc.maxDiscountAmount === 'number' ? doc.maxDiscountAmount : null,
    minOrderAmount: Number(doc.minOrderAmount ?? 0),
    maxUses: typeof doc.maxUses === 'number' ? doc.maxUses : null,
    usedCount: Number(doc.usedCount ?? 0),
    startsAt: typeof doc.startsAt === 'string' ? doc.startsAt : null,
    expiresAt: typeof doc.expiresAt === 'string' ? doc.expiresAt : null,
    isActive: doc.isActive !== false,
    applicableCategoryIds: Array.isArray(doc.applicableCategories)
      ? doc.applicableCategories.map((c) => String(extractRelationId(c) ?? '')).filter(Boolean)
      : [],
    applicableProductIds: Array.isArray(doc.applicableProducts)
      ? doc.applicableProducts.map((p) => String(extractRelationId(p) ?? '')).filter(Boolean)
      : [],
  }
}

export async function hydrateCart(
  cartDoc: Record<string, unknown>,
  options?: {
    shippingState?: string | null
    pincode?: string | null
    shippingMethod?: 'standard' | 'express'
    paymentMethod?: 'upi' | 'card' | 'netbanking' | 'cod'
    overrideCouponCode?: string | null
    skipReservationCleanup?: boolean
  },
): Promise<HydratedCart> {
  const rawItems = Array.isArray(cartDoc.items)
    ? (cartDoc.items as Array<Record<string, unknown>>)
    : []

  if (rawItems.length === 0) {
    return buildEmptyHydratedCart(String(cartDoc.sessionId ?? ''), String(cartDoc.id ?? ''))
  }

  const uniqueProductIds = Array.from(
    new Set(rawItems.map((row) => String(extractRelationId(row.product) ?? '')).filter(Boolean)),
  )
  if (uniqueProductIds.length === 0) {
    return buildEmptyHydratedCart(String(cartDoc.sessionId ?? ''), String(cartDoc.id ?? ''))
  }

  const activeCouponCode =
    options?.overrideCouponCode !== undefined
      ? options.overrideCouponCode
      : typeof cartDoc.couponCode === 'string'
        ? cartDoc.couponCode
        : null

  const payload = await getPayloadClient()
  const [, productsRes, variantsRes, settings, couponCandidate] = await Promise.all([
    options?.skipReservationCleanup ? Promise.resolve(0) : releaseExpiredReservationsThrottled(),
    payload.find({
      collection: 'products',
      overrideAccess: true,
      depth: 0,
      limit: uniqueProductIds.length,
      where: { id: { in: uniqueProductIds } },
    }),
    payload.find({
      collection: 'product-variants',
      overrideAccess: true,
      depth: 0,
      limit: Math.min(200, Math.max(uniqueProductIds.length * 25, 30)),
      where: {
        and: [{ product: { in: uniqueProductIds } }, { isActive: { equals: true } }],
      },
    }),
    getCachedStoreSettings(),
    activeCouponCode ? loadCouponByCode(activeCouponCode) : Promise.resolve(null),
  ])

  const productMap = new Map<string, Record<string, unknown>>()
  for (const doc of productsRes.docs as unknown as Array<Record<string, unknown>>) {
    productMap.set(String(doc.id), doc)
  }

  const variantMap = new Map<string, Record<string, unknown>>()
  const siblingsByProduct = new Map<string, Array<Record<string, unknown>>>()
  for (const doc of variantsRes.docs as unknown as Array<Record<string, unknown>>) {
    variantMap.set(String(doc.id), doc)
    const pId = String(extractRelationId(doc.product) ?? '')
    if (pId) {
      const list = siblingsByProduct.get(pId) ?? []
      list.push(doc)
      siblingsByProduct.set(pId, list)
    }
  }

  const unresolvedMediaIds = new Set<string>()
  const pickChosenMediaRef = (v: Record<string, unknown>, p: Record<string, unknown>): unknown => {
    if (v.image) return v.image
    const gallery = Array.isArray(p.images) ? (p.images as Array<Record<string, unknown>>) : []
    return gallery.find((g) => g.isPrimary)?.image ?? gallery[0]?.image ?? null
  }

  for (const row of rawItems) {
    const variantId = String(extractRelationId(row.variant) ?? '')
    const productId = String(extractRelationId(row.product) ?? '')
    const v = variantMap.get(variantId)
    const p = productMap.get(productId)
    if (!v || !p || p.status !== 'active' || v.isActive === false) continue

    const chosenRef = pickChosenMediaRef(v, p)
    if (chosenRef && !serializeMedia(chosenRef)) {
      const mId = extractRelationId(chosenRef)
      if (mId) unresolvedMediaIds.add(String(mId))
    }
  }

  const mediaMap = new Map<string, ReturnType<typeof serializeMedia>>()
  if (unresolvedMediaIds.size > 0) {
    const mediaRes = await payload.find({
      collection: 'media',
      overrideAccess: true,
      depth: 0,
      limit: unresolvedMediaIds.size,
      where: { id: { in: Array.from(unresolvedMediaIds) } },
    })
    for (const doc of mediaRes.docs as unknown as Array<Record<string, unknown>>) {
      mediaMap.set(String(doc.id), serializeMedia(doc))
    }
  }

  const hydratedItems: HydratedCartItem[] = []
  for (const row of rawItems) {
    const variantId = String(extractRelationId(row.variant) ?? '')
    const productId = String(extractRelationId(row.product) ?? '')
    if (!variantId || !productId) continue

    const v = variantMap.get(variantId)
    const p = productMap.get(productId)
    if (!v || !p || p.status !== 'active' || v.isActive === false) continue

    const availableStock = computeAvailableStock(
      Number(v.stock ?? 0),
      Number(v.reservedStock ?? 0),
    )

    const chosenRef = pickChosenMediaRef(v, p)
    const chosenMedia =
      serializeMedia(chosenRef) ??
      (() => {
        const mId = extractRelationId(chosenRef)
        return mId ? (mediaMap.get(String(mId)) ?? null) : null
      })()

    const siblingDocs = siblingsByProduct.get(productId) ?? []
    hydratedItems.push({
      id: String(row.id ?? variantId),
      productId: String(p.id),
      productSlug: String(p.slug),
      productTitle: String(p.title),
      variantId: String(v.id),
      variantTitle: String(v.title),
      sku: String(v.sku),
      optionColor: String(v.optionColor ?? ''),
      optionEdition: String(v.optionEdition ?? 'Standard'),
      unitPrice: Number(v.price ?? 0),
      compareAtPrice: typeof v.compareAtPrice === 'number' ? v.compareAtPrice : null,
      quantity: Math.max(1, Number(row.quantity ?? 1)),
      availableStock,
      codEligible: p.codEligible !== false,
      hsnCode: String(p.hsnCode ?? '8518'),
      gstRate: Number(p.gstRate ?? settings.defaultGstRate),
      weightGrams: Number(v.weightGrams ?? 350),
      categoryId: extractRelationId(p.category) ? String(extractRelationId(p.category)) : null,
      imageUrl: chosenMedia?.url ?? null,
      imageAlt: chosenMedia?.alt ?? String(p.title),
      availableVariants: siblingDocs.map((sv) => ({
        id: String(sv.id),
        title: String(sv.title),
        sku: String(sv.sku),
        price: Number(sv.price ?? 0),
        availableStock: computeAvailableStock(
          Number(sv.stock ?? 0),
          Number(sv.reservedStock ?? 0),
        ),
      })),
    })
  }

  const lineInputs: PricedLineInput[] = hydratedItems.map((i) => ({
    productId: i.productId,
    variantId: i.variantId,
    categoryId: i.categoryId,
    title: i.productTitle,
    variantTitle: i.variantTitle,
    sku: i.sku,
    hsnCode: i.hsnCode,
    gstRate: i.gstRate,
    unitPrice: i.unitPrice,
    quantity: i.quantity,
    weightGrams: i.weightGrams,
    codEligible: i.codEligible,
    imageUrl: i.imageUrl,
  }))

  const quote = calculateCheckoutPricing({
    items: lineInputs,
    shippingState: options?.shippingState,
    pincode: options?.pincode,
    shippingMethod: options?.shippingMethod,
    paymentMethod: options?.paymentMethod,
    coupon: couponCandidate,
    config: settings,
  })

  return {
    id: String(cartDoc.id),
    sessionId: String(cartDoc.sessionId),
    couponCode: quote.couponCode,
    itemCount: hydratedItems.reduce((sum, i) => sum + i.quantity, 0),
    items: hydratedItems,
    quote,
  }
}
