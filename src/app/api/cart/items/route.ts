import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { addCartItemSchema } from '@/lib/validation/schemas'
import {
  findActiveCartRecord,
  getOrCreateCartSessionId,
  hydrateCart,
} from '@/lib/commerce/cart'
import { computeAvailableStock, releaseExpiredReservationsThrottled } from '@/lib/commerce/inventory'
import { getPayloadClient } from '@/lib/payload'
import { extractRelationId } from '@/access/roles'

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = addCartItemSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid cart item payload.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()

  const [, user, sessionId, variant] = await Promise.all([
    releaseExpiredReservationsThrottled(),
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
    payload
      .findByID({
        collection: 'product-variants',
        id: validation.data.variantId,
        overrideAccess: true,
        depth: 0,
      })
      .then((doc) => doc as unknown as Record<string, unknown>)
      .catch(() => null),
  ])

  if (!variant) {
    return apiError('NOT_FOUND', 'Selected product variant was not found.', 404)
  }

  if (variant.isActive === false) {
    return apiError('UNAVAILABLE', 'This variant is currently unavailable.', 409)
  }

  const productId = String(extractRelationId(variant.product) ?? '')
  const available = computeAvailableStock(
    Number(variant.stock ?? 0),
    Number(variant.reservedStock ?? 0),
  )
  if (available <= 0) {
    return apiError('OUT_OF_STOCK', 'This item is currently out of stock.', 409)
  }

  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)

  const existingItems = Array.isArray(cartDoc.items)
    ? (cartDoc.items as Array<Record<string, unknown>>)
    : []

  const nextItems = existingItems.map((row) => ({
    product: String(extractRelationId(row.product) ?? ''),
    variant: String(extractRelationId(row.variant) ?? ''),
    quantity: Number(row.quantity ?? 1),
    unitPriceSnapshot: Number(row.unitPriceSnapshot ?? 0),
  }))

  const matchIdx = nextItems.findIndex((i) => i.variant === String(variant.id))
  const desiredQty = (matchIdx >= 0 ? nextItems[matchIdx].quantity : 0) + validation.data.quantity

  if (desiredQty > available) {
    return apiError(
      'STOCK_LIMIT',
      `Only ${available} unit(s) available right now.`,
      409,
    )
  }

  if (matchIdx >= 0) {
    nextItems[matchIdx].quantity = desiredQty
    nextItems[matchIdx].unitPriceSnapshot = Number(variant.price ?? 0)
  } else {
    nextItems.push({
      product: productId,
      variant: String(variant.id),
      quantity: validation.data.quantity,
      unitPriceSnapshot: Number(variant.price ?? 0),
    })
  }

  const updated = (await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    depth: 0,
    data: { items: nextItems },
  })) as unknown as Record<string, unknown>

  const hydrated = await hydrateCart(updated, { skipReservationCleanup: true })
  return apiOk({ cart: hydrated }, null, 201)
}
