import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, PayloadRequest } from 'payload'
import { extractRelationId } from '@/access/roles'
import { CACHE_TAGS, safeRevalidatePath, safeRevalidateTag } from './revalidate'

async function recomputeProductVariantSummary(
  productId: string | number,
  req: PayloadRequest,
) {
  const variantsRes = await req.payload.find({
    collection: 'product-variants',
    where: {
      and: [
        { product: { equals: productId } },
        { isActive: { equals: true } },
      ],
    },
    limit: 200,
    depth: 0,
    overrideAccess: true,
    req,
  })

  const activeVariants = variantsRes.docs as Array<{
    price?: number | null
    compareAtPrice?: number | null
    stock?: number | null
    reservedStock?: number | null
  }>

  let minPrice = 0
  let maxCompareAt: number | null = null
  let totalAvailable = 0

  for (const v of activeVariants) {
    const price = typeof v.price === 'number' ? v.price : 0
    if (minPrice === 0 || (price > 0 && price < minPrice)) {
      minPrice = price
    }
    if (typeof v.compareAtPrice === 'number' && v.compareAtPrice > price) {
      if (maxCompareAt === null || v.compareAtPrice > maxCompareAt) {
        maxCompareAt = v.compareAtPrice
      }
    }
    const stock = typeof v.stock === 'number' ? v.stock : 0
    const reserved = typeof v.reservedStock === 'number' ? v.reservedStock : 0
    totalAvailable += Math.max(0, stock - reserved)
  }

  try {
    const updated = (await req.payload.update({
      collection: 'products',
      id: productId,
      data: {
        basePrice: minPrice,
        compareAtPrice: maxCompareAt,
        totalStock: totalAvailable,
      },
      overrideAccess: true,
      depth: 0,
      context: {
        skipProductSync: true,
        disableRevalidate: req.context?.disableRevalidate,
      },
      req,
    })) as { slug?: string | null }

    if (!req.context?.disableRevalidate) {
      safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
      if (updated?.slug) {
        safeRevalidateTag(CACHE_TAGS.product(updated.slug))
        safeRevalidatePath(`/products/${updated.slug}`)
      }
      safeRevalidatePath('/')
      safeRevalidatePath('/products')
    }
  } catch {
    // Product may have been deleted concurrently
  }
}

export const syncProductAfterVariantChange: CollectionAfterChangeHook = async ({
  doc,
  req,
}) => {
  if (req.context?.skipProductSync) return doc
  const productId = extractRelationId(doc?.product)
  if (productId !== null) {
    await recomputeProductVariantSummary(productId, req)
  }
  return doc
}

export const syncProductAfterVariantDelete: CollectionAfterDeleteHook = async ({
  doc,
  req,
}) => {
  if (req.context?.skipProductSync) return doc
  const productId = extractRelationId(doc?.product)
  if (productId !== null) {
    await recomputeProductVariantSummary(productId, req)
  }
  return doc
}

async function recomputeProductReviewSummary(
  productId: string | number,
  req: PayloadRequest,
) {
  const reviewsRes = await req.payload.find({
    collection: 'reviews',
    where: {
      and: [
        { product: { equals: productId } },
        { status: { equals: 'approved' } },
      ],
    },
    limit: 500,
    depth: 0,
    overrideAccess: true,
    req,
  })

  const approved = reviewsRes.docs as Array<{ rating?: number | null }>
  const reviewCount = approved.length
  const avg =
    reviewCount > 0
      ? Math.round(
          (approved.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviewCount) * 10,
        ) / 10
      : 0

  try {
    const updated = (await req.payload.update({
      collection: 'products',
      id: productId,
      data: {
        averageRating: avg,
        reviewCount,
      },
      overrideAccess: true,
      depth: 0,
      context: {
        skipReviewSync: true,
        disableRevalidate: req.context?.disableRevalidate,
      },
      req,
    })) as { slug?: string | null }

    if (!req.context?.disableRevalidate) {
      safeRevalidateTag(CACHE_TAGS.reviews(productId))
      safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
      if (updated?.slug) {
        safeRevalidateTag(CACHE_TAGS.product(updated.slug))
        safeRevalidatePath(`/products/${updated.slug}`)
      }
    }
  } catch {
    // Product may not exist
  }
}

export const syncProductAfterReviewChange: CollectionAfterChangeHook = async ({
  doc,
  req,
}) => {
  if (req.context?.skipReviewSync) return doc
  const productId = extractRelationId(doc?.product)
  if (productId !== null) {
    await recomputeProductReviewSummary(productId, req)
  }
  return doc
}

export const syncProductAfterReviewDelete: CollectionAfterDeleteHook = async ({
  doc,
  req,
}) => {
  if (req.context?.skipReviewSync) return doc
  const productId = extractRelationId(doc?.product)
  if (productId !== null) {
    await recomputeProductReviewSummary(productId, req)
  }
  return doc
}
