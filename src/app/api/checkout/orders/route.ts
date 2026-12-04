import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { createOrderSchema } from '@/lib/validation/schemas'
import { findActiveCartRecord, getOrCreateCartSessionId } from '@/lib/commerce/cart'
import { createCheckoutOrder, sanitizeClientPayment } from '@/lib/commerce/orders'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`checkout:order:${ip}`, 12, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many checkout attempts. Please pause briefly.', 429)
  }

  const parsedBody = await parseJsonBody<Record<string, unknown>>(request)
  if (!parsedBody.ok) return parsedBody.response

  const headerKey = request.headers.get('idempotency-key')
  const mergedInput = {
    ...parsedBody.body,
    ...(headerKey && !parsedBody.body.idempotencyKey ? { idempotencyKey: headerKey } : {}),
  }

  const validation = createOrderSchema.safeParse(mergedInput)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Please review the checkout details highlighted below.',
      422,
      formatZodError(validation.error),
    )
  }

  const data = validation.data
  const [user, sessionId] = await Promise.all([
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
  ])
  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)

  const billingAddress =
    data.billingSameAsShipping || !data.billingAddress
      ? data.shippingAddress
      : data.billingAddress

  const headerProvider = request.headers.get('x-qa-provider')?.trim()
  const cookieHeader = request.headers.get('cookie') || ''
  const cookieMatch = /(?:^|;\s*)nx_qa_provider=(razorpay|demo_gateway)\b/.exec(cookieHeader)
  const rawQaProvider = headerProvider || cookieMatch?.[1]
  const preferredProvider =
    rawQaProvider === 'razorpay' || rawQaProvider === 'demo_gateway' ? rawQaProvider : undefined

  const result = await createCheckoutOrder({
    cartDoc,
    userId: user?.id ?? null,
    idempotencyKey: data.idempotencyKey,
    email: data.email,
    phone: data.phone,
    buyerGstin: data.buyerGstin || undefined,
    shippingAddress: data.shippingAddress,
    billingAddress,
    shippingMethod: data.shippingMethod,
    paymentMethod: data.paymentMethod,
    couponCode: data.couponCode,
    applyStoreCredit: data.applyStoreCredit,
    giftCardCode: data.giftCardCode,
    codOtpCode: data.codOtpCode,
    codOtpToken: data.codOtpToken,
    preferredProvider,
    attribution: data.attribution,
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
