import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { couponApplySchema } from '@/lib/validation/schemas'
import {
  findActiveCartRecord,
  getOrCreateCartSessionId,
  hydrateCart,
  loadCouponByCode,
} from '@/lib/commerce/cart'
import { getPayloadClient } from '@/lib/payload'

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = couponApplySchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Enter a valid coupon code.', 422, formatZodError(validation.error))
  }

  const [coupon, user, sessionId] = await Promise.all([
    loadCouponByCode(validation.data.code),
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
  ])
  if (!coupon) {
    return apiError('INVALID_COUPON', `Coupon code "${validation.data.code}" was not found.`, 404)
  }

  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)

  const preview = await hydrateCart(cartDoc, { overrideCouponCode: coupon.code })
  if (!preview.quote.couponCode) {
    return apiError(
      'COUPON_INELIGIBLE',
      preview.quote.couponError || 'Coupon cannot be applied to this cart.',
      422,
    )
  }

  const payload = await getPayloadClient()
  const updated = (await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    depth: 0,
    data: { couponCode: coupon.code },
  })) as unknown as Record<string, unknown>

  return apiOk({ cart: { ...preview, id: String(updated.id) } })
}

export async function DELETE() {
  const [user, sessionId] = await Promise.all([
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
  ])
  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)
  const payload = await getPayloadClient()

  const updated = (await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    depth: 0,
    data: { couponCode: null },
  })) as unknown as Record<string, unknown>

  const hydrated = await hydrateCart(updated, { skipReservationCleanup: true })
  return apiOk({ cart: hydrated })
}
