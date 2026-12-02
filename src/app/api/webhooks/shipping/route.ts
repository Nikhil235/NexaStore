import { z } from 'zod'
import { apiError, apiOk, formatZodError } from '@/lib/api-response'
import {
  reconcileShippingWebhookEvent,
  verifyShippingWebhookSignature,
} from '@/lib/commerce/shipping'
import { reportOperationalAlert } from '@/lib/commerce/monitoring'
import { getPayloadClient } from '@/lib/payload'

const shippingWebhookSchema = z
  .object({
    eventId: z.string().trim().min(1, 'eventId is required').max(120),
    orderNumber: z.string().trim().max(40).optional(),
    trackingNumber: z.string().trim().max(80).optional(),
    carrier: z.enum(['Delhivery', 'Shiprocket', 'BlueDart', 'Manual']).optional(),
    status: z.enum(['packed', 'shipped', 'out_for_delivery', 'delivered', 'rto_returned']),
    trackingUrl: z.string().trim().max(300).optional(),
    estimatedDelivery: z.string().trim().max(80).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((data) => Boolean(data.orderNumber || data.trackingNumber), {
    message: 'Either orderNumber or trackingNumber is required.',
    path: ['orderNumber'],
  })

export async function POST(request: Request) {
  if (!process.env.SHIPPING_WEBHOOK_SECRET?.trim()) {
    return apiError(
      'WEBHOOK_NOT_CONFIGURED',
      'Shipping webhook secret is not configured.',
      503,
    )
  }

  const rawBody = await request.text()
  const signature = request.headers.get('x-shipping-signature')

  if (!verifyShippingWebhookSignature(rawBody, signature)) {
    return apiError('INVALID_SIGNATURE', 'Shipping webhook signature verification failed.', 401)
  }

  let rawJson: unknown
  try {
    rawJson = JSON.parse(rawBody)
  } catch {
    return apiError('INVALID_JSON', 'Shipping webhook body must be valid JSON.', 400)
  }

  const validation = shippingWebhookSchema.safeParse(rawJson)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid shipping webhook payload.',
      422,
      formatZodError(validation.error),
    )
  }

  const parsed = validation.data
  const payload = await getPayloadClient()

  const existing = await payload.find({
    collection: 'webhook-events',
    overrideAccess: true,
    limit: 1,
    where: { eventId: { equals: parsed.eventId } },
  })
  if (existing.docs.length > 0) {
    return apiOk({ received: true, deduplicated: true, eventId: parsed.eventId })
  }

  let eventLog: Record<string, unknown>
  try {
    eventLog = (await payload.create({
      collection: 'webhook-events',
      overrideAccess: true,
      data: {
        provider: 'shipping' as never,
        eventId: parsed.eventId,
        type: `shipping.${parsed.status}`,
        status: 'received',
        payload: parsed as unknown as Record<string, unknown>,
      },
    })) as unknown as Record<string, unknown>
  } catch (err) {
    const raced = await payload.find({
      collection: 'webhook-events',
      overrideAccess: true,
      limit: 1,
      where: { eventId: { equals: parsed.eventId } },
    })
    if (raced.docs.length > 0) {
      return apiOk({ received: true, deduplicated: true, eventId: parsed.eventId })
    }
    throw err
  }

  try {
    const order = await reconcileShippingWebhookEvent(parsed)
    await payload.update({
      collection: 'webhook-events',
      id: String(eventLog.id),
      overrideAccess: true,
      data: {
        status: 'processed',
        processedAt: new Date().toISOString(),
      },
    })

    return apiOk({
      received: true,
      deduplicated: false,
      eventId: parsed.eventId,
      orderNumber: String(order.orderNumber),
      status: String(order.status),
      fulfillmentStatus: String(order.fulfillmentStatus),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Shipping webhook processing failed.'
    await payload.update({
      collection: 'webhook-events',
      id: String(eventLog.id),
      overrideAccess: true,
      data: {
        status: 'failed',
        errorMessage: message.slice(0, 300),
        processedAt: new Date().toISOString(),
      },
    })
    void reportOperationalAlert({
      severity: 'error',
      source: 'webhook:shipping',
      message,
      context: { eventId: parsed.eventId, orderNumber: parsed.orderNumber },
    })
    return apiError('SHIPPING_RECONCILE_FAILED', message, 422)
  }
}
