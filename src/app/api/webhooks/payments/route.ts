import crypto from 'crypto'
import { extractRelationId } from '@/access/roles'
import { apiError, apiOk } from '@/lib/api-response'
import { parseRazorpayWebhookPayload } from '@/lib/commerce/payment-crypto'
import {
  reconcilePaymentFailed,
  reconcilePaymentRefunded,
  reconcilePaymentSucceeded,
  verifyWebhookSignature,
} from '@/lib/commerce/payments'
import { reportOperationalAlert } from '@/lib/commerce/monitoring'
import { getPayloadClient } from '@/lib/payload'

async function resolveOrderIdFromRazorpayRefs(params: {
  notesOrderId: string | null
  razorpayOrderId: string | null
  razorpayPaymentId: string | null
}): Promise<string | null> {
  if (params.notesOrderId) return params.notesOrderId

  const payload = await getPayloadClient()
  const ors: Array<Record<string, unknown>> = []
  if (params.razorpayOrderId) {
    ors.push({ gatewayOrderId: { equals: params.razorpayOrderId } })
    ors.push({ providerPaymentIntentId: { equals: params.razorpayOrderId } })
  }
  if (params.razorpayPaymentId) {
    ors.push({ gatewayPaymentId: { equals: params.razorpayPaymentId } })
  }
  if (ors.length === 0) return null

  const paymentRes = await payload.find({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { or: ors as never },
  })
  const orderRel = (paymentRes.docs[0] as unknown as Record<string, unknown> | undefined)?.order
  const orderId = extractRelationId(orderRel)
  return orderId ? String(orderId) : null
}

export async function POST(request: Request) {
  const rawBody = await request.text()
  const stripeSig = request.headers.get('stripe-signature')
  const razorpaySig = request.headers.get('x-razorpay-signature')

  if (!stripeSig && !razorpaySig) {
    return apiError('INVALID_SIGNATURE', 'Missing webhook signature header.', 401)
  }

  const provider: 'stripe' | 'razorpay' = stripeSig ? 'stripe' : 'razorpay'

  const verified = verifyWebhookSignature({
    provider,
    rawBody,
    signatureHeader: stripeSig ?? razorpaySig,
  })
  if (!verified) {
    return apiError('INVALID_SIGNATURE', 'Webhook signature verification failed.', 401)
  }

  let event: Record<string, unknown>
  try {
    event = JSON.parse(rawBody) as Record<string, unknown>
  } catch {
    return apiError('INVALID_JSON', 'Webhook body must be JSON.', 400)
  }

  const razorpayEventHeaderId = request.headers.get('x-razorpay-event-id')
  const eventId = String(
    razorpayEventHeaderId ||
      event.id ||
      `evt_${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 24)}`,
  )
  const eventType = String(event.event || event.type || 'unknown')

  const payload = await getPayloadClient()

  // Idempotency deduplication via WebhookEvents
  const existing = await payload.find({
    collection: 'webhook-events',
    overrideAccess: true,
    limit: 1,
    where: { eventId: { equals: eventId } },
  })
  if (existing.docs.length > 0) {
    return apiOk({ received: true, deduplicated: true, eventId })
  }

  let eventLog: Record<string, unknown>
  try {
    eventLog = (await payload.create({
      collection: 'webhook-events',
      overrideAccess: true,
      data: {
        provider,
        eventId,
        type: eventType,
        status: 'received',
        payload: event,
      },
    })) as unknown as Record<string, unknown>
  } catch (err) {
    // Handle concurrent duplicate delivery hitting SQLite UNIQUE index on eventId
    const raced = await payload.find({
      collection: 'webhook-events',
      overrideAccess: true,
      limit: 1,
      where: { eventId: { equals: eventId } },
    })
    if (raced.docs.length > 0) {
      return apiOk({ received: true, deduplicated: true, eventId })
    }
    throw err
  }

  try {
    if (provider === 'razorpay') {
      const parsed = parseRazorpayWebhookPayload(event)
      const orderId = await resolveOrderIdFromRazorpayRefs({
        notesOrderId: parsed.notesOrderId,
        razorpayOrderId: parsed.razorpayOrderId,
        razorpayPaymentId: parsed.razorpayPaymentId,
      })

      if (!orderId) {
        await payload.update({
          collection: 'webhook-events',
          id: String(eventLog.id),
          overrideAccess: true,
          data: { status: 'ignored', processedAt: new Date().toISOString() },
        })
        return apiOk({ received: true, status: 'ignored' })
      }

      if (parsed.eventType === 'payment.captured' || parsed.eventType === 'order.paid') {
        await reconcilePaymentSucceeded({
          orderId,
          providerPaymentIntentId: parsed.razorpayOrderId ?? undefined,
          gatewayPaymentId: parsed.razorpayPaymentId ?? undefined,
          expectedAmountPaise: parsed.amountPaise,
          expectedCurrency: parsed.currency,
          metadata: {
            webhookEventId: eventId,
            webhookEventType: parsed.eventType,
            razorpayOrderId: parsed.razorpayOrderId,
            razorpayPaymentId: parsed.razorpayPaymentId,
          },
        })
      } else if (parsed.eventType === 'payment.failed') {
        await reconcilePaymentFailed({
          orderId,
          providerPaymentIntentId: parsed.razorpayOrderId ?? undefined,
          gatewayPaymentId: parsed.razorpayPaymentId ?? undefined,
          failureReason: parsed.failureReason || 'Payment failed via Razorpay webhook',
          metadata: {
            webhookEventId: eventId,
            webhookEventType: parsed.eventType,
          },
        })
      } else if (parsed.eventType === 'refund.processed') {
        await reconcilePaymentRefunded({
          orderId,
          refundAmountInr: parsed.refundAmountInr,
          gatewayRefundId: parsed.razorpayRefundId,
          metadata: {
            webhookEventId: eventId,
            webhookEventType: parsed.eventType,
            razorpayRefundId: parsed.razorpayRefundId,
          },
        })
      } else {
        await payload.update({
          collection: 'webhook-events',
          id: String(eventLog.id),
          overrideAccess: true,
          data: { status: 'ignored', processedAt: new Date().toISOString() },
        })
        return apiOk({ received: true, status: 'ignored', eventId })
      }
    } else {
      // Stripe webhook handling
      const dataObj = (event.data as Record<string, unknown> | undefined)?.object as
        | Record<string, unknown>
        | undefined
      const metadata = (dataObj?.metadata ?? event.metadata ?? {}) as Record<string, unknown>
      const orderId = metadata.orderId ? String(metadata.orderId) : null

      if (!orderId) {
        await payload.update({
          collection: 'webhook-events',
          id: String(eventLog.id),
          overrideAccess: true,
          data: { status: 'ignored', processedAt: new Date().toISOString() },
        })
        return apiOk({ received: true, status: 'ignored' })
      }

      if (eventType === 'payment_intent.succeeded') {
        await reconcilePaymentSucceeded({
          orderId,
          metadata: { webhookEventId: eventId, webhookEventType: eventType },
        })
      } else if (eventType === 'payment_intent.payment_failed') {
        await reconcilePaymentFailed({
          orderId,
          failureReason: String(metadata.reason || 'Payment failed via Stripe webhook'),
          metadata: { webhookEventId: eventId, webhookEventType: eventType },
        })
      } else if (eventType === 'charge.refunded') {
        await reconcilePaymentRefunded({
          orderId,
          metadata: { webhookEventId: eventId, webhookEventType: eventType },
        })
      }
    }

    await payload.update({
      collection: 'webhook-events',
      id: String(eventLog.id),
      overrideAccess: true,
      data: { status: 'processed', processedAt: new Date().toISOString() },
    })
    return apiOk({ received: true, status: 'processed', eventId })
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Webhook processing failed'
    await payload.update({
      collection: 'webhook-events',
      id: String(eventLog.id),
      overrideAccess: true,
      data: {
        status: 'failed',
        errorMessage: errMsg,
        processedAt: new Date().toISOString(),
      },
    })
    void reportOperationalAlert({
      severity: 'critical',
      source: `webhook:${provider}`,
      message: errMsg,
      context: { eventId, eventType },
    })
    return apiError('WEBHOOK_FAILED', 'Webhook event processing encountered an error.', 500)
  }
}
