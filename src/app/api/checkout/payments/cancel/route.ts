import { extractRelationId } from '@/access/roles'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { reconcilePaymentFailed } from '@/lib/commerce/payments'
import { isStaffRole } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { cancelPaymentSchema } from '@/lib/validation/schemas'

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = cancelPaymentSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid payment cancellation payload.',
      422,
      formatZodError(validation.error),
    )
  }

  const { orderNumber, email, mode, reason } = validation.data
  const user = await appAuth.getCurrentUser()
  const payload = await getPayloadClient()

  const orderRes = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { orderNumber: { equals: orderNumber.toUpperCase() } },
  })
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
  const hasMatchingEmail = Boolean(email && email === orderEmail)

  if (!isStaff && !isOwner && !hasMatchingEmail) {
    return apiError('FORBIDDEN', 'You do not have permission to update this payment.', 403)
  }

  if (order.paymentStatus === 'paid') {
    return apiError('ALREADY_PAID', 'Order is already paid and cannot be cancelled here.', 409)
  }

  const defaultReason =
    mode === 'cancelled'
      ? 'Customer dismissed Razorpay Checkout before completing payment'
      : 'Payment failed during Razorpay Checkout'

  const updated = await reconcilePaymentFailed({
    orderId: String(order.id),
    failureReason: reason || defaultReason,
    markCancelled: mode === 'cancelled',
    metadata: {
      clientReportedAt: new Date().toISOString(),
      clientOutcome: mode,
    },
  })

  return apiOk({ order: updated, status: mode })
}
