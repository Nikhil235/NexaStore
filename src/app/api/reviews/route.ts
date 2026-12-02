import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { createReviewSchema } from '@/lib/validation/schemas'
import { extractRelationId } from '@/access/roles'
import { checkRateLimit } from '@/lib/commerce/rate-limit'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const productId = searchParams.get('productId')
  if (!productId) {
    return apiError('MISSING_PRODUCT', 'productId query parameter is required.', 400)
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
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
  })
  return apiOk({ reviews: res.docs }, { total: res.totalDocs })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to write a product review.', 401)
  }

  const rl = checkRateLimit(`review:${user.id}`, 5, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many review submissions. Please wait a minute.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = createReviewSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please check your review details.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()

  const duplicateCheck = await payload.find({
    collection: 'reviews',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: {
      and: [
        { product: { equals: validation.data.productId } },
        { user: { equals: user.id } },
      ],
    },
  })
  if (duplicateCheck.docs.length > 0) {
    return apiError('DUPLICATE_REVIEW', 'You have already submitted a review for this product.', 409)
  }

  // Determine verified purchase server-side from user's paid/delivered orders
  const userOrders = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    limit: 100,
    where: {
      and: [
        { user: { equals: user.id } },
        { status: { in: ['confirmed', 'processing', 'shipped', 'delivered'] } },
      ],
    },
  })

  let isVerifiedPurchase = false
  for (const ord of userOrders.docs as unknown as Array<Record<string, unknown>>) {
    const items = Array.isArray(ord.items) ? (ord.items as Array<Record<string, unknown>>) : []
    if (items.some((i) => String(extractRelationId(i.product)) === validation.data.productId)) {
      isVerifiedPurchase = true
      break
    }
  }

  const created = await payload.create({
    collection: 'reviews',
    overrideAccess: true,
    data: {
      product: validation.data.productId,
      user: user.id,
      authorName: user.name,
      rating: validation.data.rating,
      title: validation.data.title,
      body: validation.data.body,
      helpfulCount: 0,
      photoUrls: (validation.data.photoUrls ?? []).map((url) => ({ url })),
      isVerifiedPurchase,
      status: 'pending',
    },
  })

  return apiOk(
    {
      review: created,
      message: 'Thank you! Your review has been submitted for moderation.',
    },
    null,
    201,
  )
}
