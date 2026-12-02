import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { writeAuditLog } from '@/lib/commerce/audit'
import { buildEmailStoreContext, sendTransactionalEmail } from '@/lib/commerce/email'
import { renderShipmentDispatchedEmail, type EmailOrderSnapshot } from '@/lib/commerce/email-templates'
import { canTransitionOrderStatus, type OrderStatus } from '@/lib/commerce/order-state'
import { hasPermission } from '@/lib/commerce/rbac'
import { createCarrierShipment } from '@/lib/commerce/shipping'
import { sendWhatsAppMessage } from '@/lib/commerce/whatsapp'
import { getPayloadClient } from '@/lib/payload'

const dispatchSchema = z.object({
  carrier: z.enum(['Delhivery', 'Shiprocket', 'BlueDart', 'Manual']).default('Delhivery'),
  trackingNumber: z.string().trim().max(80).optional(),
  estimatedDelivery: z.string().trim().max(80).optional(),
})

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'orders:fulfill')) {
    return apiError('FORBIDDEN', 'Order fulfillment permissions required.', 403)
  }

  const { id } = await context.params
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = dispatchSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid dispatch payload.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  let order: Record<string, unknown>
  try {
    order = (await payload.findByID({
      collection: 'orders',
      id,
      user: user as never,
      overrideAccess: false,
      depth: 0,
    })) as unknown as Record<string, unknown>
  } catch {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }

  const currentStatus = String(order.status ?? 'confirmed') as OrderStatus
  if (!canTransitionOrderStatus(currentStatus, 'shipped') && currentStatus !== 'shipped') {
    return apiError('INVALID_TRANSITION', `Cannot dispatch order from "${currentStatus}" state.`, 409)
  }

  const generated = await createCarrierShipment({
    order,
    carrier: validation.data.carrier,
    trackingNumber: validation.data.trackingNumber,
    estimatedDelivery: validation.data.estimatedDelivery,
  })

  const existingShipment = (order.shipment as Record<string, unknown> | undefined) ?? {}
  const updated = (await payload.update({
    collection: 'orders',
    id,
    overrideAccess: true,
    data: {
      status: 'shipped',
      fulfillmentStatus: 'shipped',
      shipment: {
        ...existingShipment,
        carrier: generated.carrier,
        trackingNumber: generated.trackingNumber,
        trackingUrl: generated.trackingUrl || undefined,
        estimatedDelivery: generated.estimatedDelivery,
        shippedAt:
          typeof existingShipment.shippedAt === 'string' && existingShipment.shippedAt
            ? existingShipment.shippedAt
            : new Date().toISOString(),
      },
    },
  })) as unknown as Record<string, unknown>

  const orderNumber = String(updated.orderNumber)
  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'order.dispatch_awb',
    entityType: 'orders',
    entityId: orderNumber,
    summary: `Generated AWB ${generated.trackingNumber} via ${generated.carrier} (${generated.mode})`,
  })

  const storeCtx = await buildEmailStoreContext()
  const rendered = renderShipmentDispatchedEmail(updated as unknown as EmailOrderSnapshot, storeCtx)
  await sendTransactionalEmail({
    to: String(updated.email),
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    idempotencyKey: `shipment-dispatched:${orderNumber}`,
    eventType: 'shipment_dispatched',
    orderNumber,
  })
  if (updated.phone) {
    await sendWhatsAppMessage({
      to: String(updated.phone),
      templateKey: 'shipment_dispatched',
      orderNumber,
      dedupeKey: `wa-dispatched:${orderNumber}`,
      text: `NexaStore: Order ${orderNumber} dispatched via ${generated.carrier} (AWB ${generated.trackingNumber}).`,
    })
  }

  return apiOk({ order: updated, shipment: generated })
}
