import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { trackOrderSchema } from '@/lib/validation/schemas'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`orders:track:${ip}`, 20, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many tracking requests. Please pause briefly.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = trackOrderSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Provide both order number and email.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: {
      and: [
        { orderNumber: { equals: validation.data.orderNumber } },
        { email: { equals: validation.data.email } },
      ],
    },
  })

  const order = res.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) {
    return apiError('NOT_FOUND', 'No order matched that order number and email address.', 404)
  }

  return apiOk({
    order: {
      orderNumber: order.orderNumber,
      invoiceNumber: order.invoiceNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      paymentMethod: order.paymentMethod,
      shippingMethod: order.shippingMethod,
      grandTotal: order.grandTotal,
      gstType: order.gstType,
      cgstTotal: order.cgstTotal,
      sgstTotal: order.sgstTotal,
      igstTotal: order.igstTotal,
      taxTotal: order.taxTotal,
      placedAt: order.placedAt,
      shipment: order.shipment,
      shippingCity: (order.shippingAddress as Record<string, unknown> | undefined)?.city,
      shippingState: (order.shippingAddress as Record<string, unknown> | undefined)?.state,
      shippingPincode: (order.shippingAddress as Record<string, unknown> | undefined)?.pincode,
      items: Array.isArray(order.items)
        ? (order.items as Array<Record<string, unknown>>).map((i) => ({
            titleSnapshot: i.titleSnapshot,
            variantTitleSnapshot: i.variantTitleSnapshot,
            sku: i.sku,
            quantity: i.quantity,
            lineTotal: i.lineTotal,
          }))
        : [],
    },
  })
}
