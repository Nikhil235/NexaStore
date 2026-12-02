import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { getPayloadClient } from '@/lib/payload'
import {
  reconcilePaymentSucceeded,
  verifyRazorpayPaymentSignature,
} from '@/lib/commerce/payments'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { razorpayVerifySchema } from '@/lib/validation/schemas'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`checkout:razorpay:verify:${ip}`, 20, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many payment verification attempts.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = razorpayVerifySchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid Razorpay verification payload.',
      422,
      formatZodError(validation.error),
    )
  }

  const { orderNumber, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    validation.data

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

  // Ensure the Razorpay order ID actually belongs to this NexaStore order
  const paymentRes = await payload.find({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    limit: 5,
    where: {
      and: [
        { order: { equals: String(order.id) } },
        {
          or: [
            { gatewayOrderId: { equals: razorpay_order_id } },
            { providerPaymentIntentId: { equals: razorpay_order_id } },
          ],
        },
      ],
    },
  })

  const matchedPayment = paymentRes.docs[0] as unknown as Record<string, unknown> | undefined
  if (!matchedPayment) {
    return apiError(
      'ORDER_MISMATCH',
      'Razorpay order ID does not match this NexaStore order.',
      400,
    )
  }

  if (matchedPayment.provider !== 'razorpay') {
    return apiError(
      'PROVIDER_MISMATCH',
      'Payment record is not a Razorpay order.',
      400,
    )
  }

  if (order.status === 'cancelled' || order.status === 'refunded') {
    return apiError(
      'INVALID_STATE',
      'Cannot verify payment for a cancelled or refunded order.',
      409,
    )
  }

  if (order.paymentStatus === 'paid') {
    return apiOk({ order, status: 'succeeded', verified: true, alreadyPaid: true })
  }

  const signatureValid = verifyRazorpayPaymentSignature({
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
  })

  if (!signatureValid) {
    return apiError('INVALID_SIGNATURE', 'Razorpay payment signature verification failed.', 400)
  }

  try {
    const updatedOrder = await reconcilePaymentSucceeded({
      orderId: String(order.id),
      providerPaymentIntentId: razorpay_order_id,
      gatewayPaymentId: razorpay_payment_id,
      metadata: {
        verifiedVia: 'razorpay_checkout_signature',
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        verifiedAt: new Date().toISOString(),
      },
    })
    return apiOk({ order: updatedOrder, status: 'succeeded', verified: true })
  } catch (err) {
    return apiError(
      'RECONCILIATION_FAILED',
      err instanceof Error ? err.message : 'Could not finalize verified payment.',
      409,
    )
  }
}
