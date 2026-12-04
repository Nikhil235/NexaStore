import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { updateCartItemSchema } from '@/lib/validation/schemas'
import {
  findActiveCartRecord,
  getOrCreateCartSessionId,
  hydrateCart,
} from '@/lib/commerce/cart'
import { computeAvailableStock, releaseExpiredReservationsThrottled } from '@/lib/commerce/inventory'
import { getPayloadClient } from '@/lib/payload'
import { extractRelationId } from '@/access/roles'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ itemId: string }> },
) {
  const { itemId } = await context.params
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = updateCartItemSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid quantity.', 422, formatZodError(validation.error))
  }

  const [, user, sessionId] = await Promise.all([
    releaseExpiredReservationsThrottled(),
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
  ])
  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)
  const payload = await getPayloadClient()

  const rawItems = Array.isArray(cartDoc.items)
    ? (cartDoc.items as Array<Record<string, unknown>>)
    : []

  const targetIdx = rawItems.findIndex(
    (row) => String(row.id) === itemId || String(extractRelationId(row.variant)) === itemId,
  )
  if (targetIdx < 0) {
    return apiError('NOT_FOUND', 'Cart item not found.', 404)
  }

  const nextItems = rawItems.map((row) => ({
    product: String(extractRelationId(row.product) ?? ''),
    variant: String(extractRelationId(row.variant) ?? ''),
    quantity: Number(row.quantity ?? 1),
    unitPriceSnapshot: Number(row.unitPriceSnapshot ?? 0),
  }))

  if (validation.data.quantity === 0) {
    nextItems.splice(targetIdx, 1)
  } else {
    const chosenVariantId = validation.data.newVariantId ?? nextItems[targetIdx].variant
    const variant = (await payload.findByID({
      collection: 'product-variants',
      id: chosenVariantId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>

    const available = computeAvailableStock(
      Number(variant.stock ?? 0),
      Number(variant.reservedStock ?? 0),
    )
    if (validation.data.quantity > available) {
      return apiError('STOCK_LIMIT', `Only ${available} unit(s) available right now.`, 409)
    }

    nextItems[targetIdx].variant = chosenVariantId
    nextItems[targetIdx].quantity = validation.data.quantity
    nextItems[targetIdx].unitPriceSnapshot = Number(variant.price ?? 0)
  }

  const updated = (await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    depth: 0,
    data: { items: nextItems },
  })) as unknown as Record<string, unknown>

  const hydrated = await hydrateCart(updated, { skipReservationCleanup: true })
  return apiOk({ cart: hydrated })
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ itemId: string }> },
) {
  const { itemId } = await context.params
  const [user, sessionId] = await Promise.all([
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
  ])
  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)
  const payload = await getPayloadClient()

  const rawItems = Array.isArray(cartDoc.items)
    ? (cartDoc.items as Array<Record<string, unknown>>)
    : []

  const filtered = rawItems
    .filter(
      (row) => String(row.id) !== itemId && String(extractRelationId(row.variant)) !== itemId,
    )
    .map((row) => ({
      product: String(extractRelationId(row.product) ?? ''),
      variant: String(extractRelationId(row.variant) ?? ''),
      quantity: Number(row.quantity ?? 1),
      unitPriceSnapshot: Number(row.unitPriceSnapshot ?? 0),
    }))

  const updated = (await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    depth: 0,
    data: { items: filtered },
  })) as unknown as Record<string, unknown>

  const hydrated = await hydrateCart(updated, { skipReservationCleanup: true })
  return apiOk({ cart: hydrated })
}
