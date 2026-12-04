import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { confirmPaymentSchema } from '@/lib/validation/schemas'
import { getPayloadClient } from '@/lib/payload'
import {
  isDemoPaymentsEnabled,
  reconcilePaymentFailed,
  reconcilePaymentSucceeded,
} from '@/lib/commerce/payments'
import { reserveStockForOrder, linkReservationsToOrder } from '@/lib/commerce/inventory'
import { getCachedStoreSettings } from '@/lib/commerce/cache'
import { extractRelationId } from '@/access/roles'
import { isStaffRole } from '@/lib/commerce/rbac'

export async function POST(request: Request) {
  if (!isDemoPaymentsEnabled()) {
    return apiError('DEMO_PAYMENTS_DISABLED', 'Demo payment confirmation is disabled.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = confirmPaymentSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid payment confirmation request.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const [user, orderRes] = await Promise.all([
    appAuth.getCurrentUser(),
    payload.find({
      collection: 'orders',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { orderNumber: { equals: validation.data.orderNumber } },
    }),
  ])

  const order = orderRes.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }

  const ownerId = extractRelationId(order.user)
  const orderEmail = String(order.email ?? '').toLowerCase()
  const isStaff = isStaffRole(user?.role)
  const isOwner = Boolean(
    user &&
      ((ownerId && String(ownerId) === String(user.id)) ||
        user.email.toLowerCase() === orderEmail),
  )
  const isVerifiedGuestOrder = Boolean(
    !ownerId && validation.data.email && validation.data.email === orderEmail,
  )

  if (!user && !isVerifiedGuestOrder) {
    return apiError('UNAUTHORIZED', 'Sign in to confirm payment.', 401)
  }

  if (user && !isStaff && !isOwner) {
    return apiError('FORBIDDEN', 'You do not have permission to confirm payment for this order.', 403)
  }

  if (order.paymentStatus === 'paid') {
    return apiOk({ order, alreadyPaid: true })
  }

  // Ensure demo confirmation can NEVER confirm a Razorpay, Stripe, or COD order
  const payRes = await payload.find({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    sort: '-createdAt',
    limit: 1,
    where: { order: { equals: String(order.id) } },
  })
  const latestPayment = payRes.docs[0] as unknown as Record<string, unknown> | undefined
  if (!latestPayment || latestPayment.provider !== 'demo_gateway') {
    return apiError(
      'PROVIDER_MISMATCH',
      'Demo confirmation can only be used for demo_gateway orders.',
      403,
    )
  }

  // If retrying after a prior failure, re-reserve stock before completing payment
  if (validation.data.outcome === 'succeed' && order.paymentStatus === 'failed') {
    const settings = await getCachedStoreSettings()
    const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
    const retryReserve = await reserveStockForOrder({
      orderId: String(order.id),
      orderNumber: String(order.orderNumber),
      ttlMinutes: settings.reservationTtlMinutes,
      items: items.map((i) => ({
        variantId: String(extractRelationId(i.variant) ?? ''),
        productId: String(extractRelationId(i.product) ?? ''),
        quantity: Number(i.quantity ?? 1),
        sku: String(i.sku ?? ''),
      })),
    })
    if (!retryReserve.ok) {
      return apiError('OUT_OF_STOCK', retryReserve.message, 409)
    }
    await linkReservationsToOrder(retryReserve.reservationIds, String(order.id))
  }

  if (validation.data.outcome === 'fail') {
    const updated = await reconcilePaymentFailed({
      orderId: String(order.id),
      failureReason: validation.data.failureReason || 'Bank declined the authorization request.',
    })
    return apiOk({ order: updated, status: 'failed' })
  }

  const updated = await reconcilePaymentSucceeded({
    orderId: String(order.id),
    preloadedOrder: order,
    preloadedPayment: latestPayment,
    metadata: {
      upiId: validation.data.upiId ?? null,
      cardLast4: validation.data.cardLast4 ?? null,
      bankName: validation.data.bankName ?? null,
      confirmedAt: new Date().toISOString(),
    },
  })

  return apiOk({ order: updated, status: 'succeeded' })
}
