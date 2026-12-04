import { extractRelationId } from '@/access/roles'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { retryCheckoutPayment, sanitizeClientPayment } from '@/lib/commerce/orders'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { isStaffRole } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { retryPaymentSchema } from '@/lib/validation/schemas'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`checkout:retry:${ip}`, 15, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many retry attempts. Please wait briefly.', 429)
  }

  const parsedBody = await parseJsonBody<Record<string, unknown>>(request)
  if (!parsedBody.ok) return parsedBody.response

  const headerKey = request.headers.get('idempotency-key')
  const merged = {
    ...parsedBody.body,
    ...(headerKey && !parsedBody.body.idempotencyKey ? { idempotencyKey: headerKey } : {}),
  }

  const validation = retryPaymentSchema.safeParse(merged)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid payment retry payload.',
      422,
      formatZodError(validation.error),
    )
  }

  const { orderNumber, email, idempotencyKey } = validation.data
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
    return apiError('FORBIDDEN', 'You do not have permission to retry payment for this order.', 403)
  }

  const headerProvider = request.headers.get('x-qa-provider')?.trim()
  const cookieHeader = request.headers.get('cookie') || ''
  const cookieMatch = /(?:^|;\s*)nx_qa_provider=(razorpay|demo_gateway)\b/.exec(cookieHeader)
  const rawQaProvider = headerProvider || cookieMatch?.[1]
  const preferredProvider =
    rawQaProvider === 'razorpay' || rawQaProvider === 'demo_gateway' ? rawQaProvider : undefined

  const result = await retryCheckoutPayment({
    orderId: String(order.id),
    idempotencyKey,
    preferredProvider,
  })

  if (!result.ok) {
    return apiError(result.code, result.message, result.status)
  }

  return apiOk(
    {
      order: result.order,
      payment: sanitizeClientPayment(result.payment),
      checkout: result.checkout,
      replayed: result.replayed,
    },
    null,
    result.replayed ? 200 : 201,
  )
}
