import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { extractRelationId } from '@/access/roles'
import { isStaffRole } from '@/lib/commerce/rbac'
import { returnRequestSchema } from '@/lib/validation/schemas'
import { buildEmailStoreContext, sendTransactionalEmail } from '@/lib/commerce/email'
import {
  renderOrderCancelledEmail,
  renderReturnUpdateEmail,
  type EmailOrderSnapshot,
} from '@/lib/commerce/email-templates'
import { releaseOrderReservations, restockOrderItems } from '@/lib/commerce/inventory'
import { restoreOrderCredits } from '@/lib/commerce/credits'
import { getCachedStoreSettings } from '@/lib/commerce/cache'

export async function GET(
  request: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  const { orderNumber } = await context.params
  const user = await appAuth.getCurrentUser()
  const { searchParams } = new URL(request.url)
  const emailParam = searchParams.get('email')?.trim().toLowerCase()

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { orderNumber: { equals: orderNumber.trim().toUpperCase() } },
  })
  const order = res.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }

  const ownerId = extractRelationId(order.user)
  const orderEmail = String(order.email ?? '').toLowerCase()
  const isStaff = isStaffRole(user?.role)
  const isOwner = Boolean(user && ((ownerId && String(ownerId) === user.id) || user.email.toLowerCase() === orderEmail))
  const hasMatchingEmail = Boolean(emailParam && emailParam === orderEmail)

  if (!isStaff && !isOwner && !hasMatchingEmail) {
    return apiError('FORBIDDEN', 'You do not have permission to view this order.', 403)
  }

  const [paymentRes, settings] = await Promise.all([
    payload.find({
      collection: 'payments',
      overrideAccess: true,
      depth: 0,
      limit: 5,
      where: { order: { equals: String(order.id) } },
    }),
    getCachedStoreSettings(),
  ])

  return apiOk({
    order,
    payments: paymentRes.docs,
    storeSettings: {
      storeName: settings.storeName,
      storeGstin: settings.storeGstin,
      warehouseAddress: settings.warehouseAddress,
      warehouseCity: settings.warehouseCity,
    },
  })
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  const { orderNumber } = await context.params
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to request a cancellation or return.', 401)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = returnRequestSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please provide a reason.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'orders',
    user: user as never,
    overrideAccess: false,
    depth: 0,
    limit: 1,
    where: { orderNumber: { equals: orderNumber.trim().toUpperCase() } },
  })
  const order = res.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }

  const status = String(order.status)
  if (status === 'cancelled' || status === 'refunded') {
    return apiError('INVALID_STATE', 'This order is already cancelled or refunded.', 409)
  }

  // If unshipped (pending_payment / payment_failed / confirmed), cancel immediately & restore/release stock
  if (status === 'pending_payment' || status === 'payment_failed' || status === 'confirmed') {
    if (status === 'pending_payment' || status === 'payment_failed') {
      await releaseOrderReservations(
        String(order.id),
        String(order.orderNumber),
        `Customer cancelled order: ${validation.data.reason}`,
      )
    } else if (Array.isArray(order.items)) {
      await restockOrderItems({
        orderNumber: String(order.orderNumber),
        items: order.items as Array<{ variant?: unknown; product?: unknown; quantity?: number }>,
        reason: 'order_cancelled',
        actorId: user.id,
      })
    }

    const updated = await payload.update({
      collection: 'orders',
      id: String(order.id),
      overrideAccess: true,
      data: {
        status: 'cancelled',
        returnRequest: {
          status: 'approved',
          reason: validation.data.reason,
          requestedAt: new Date().toISOString(),
          resolutionNote: 'Cancelled prior to dispatch; inventory released.',
        },
      },
    })

    await restoreOrderCredits(String(order.id), `Customer cancelled order: ${validation.data.reason}`)

    const storeCtx = await buildEmailStoreContext()
    const renderedCancel = renderOrderCancelledEmail(
      updated as unknown as EmailOrderSnapshot,
      storeCtx,
      { reason: validation.data.reason, cancelledBy: 'customer' },
    )
    const cancelOrderNum = String(order.orderNumber)
    await sendTransactionalEmail({
      to: String(order.email),
      subject: renderedCancel.subject,
      html: renderedCancel.html,
      text: renderedCancel.text,
      idempotencyKey: `order-cancelled:${cancelOrderNum}`,
      eventType: 'order_cancelled',
      orderNumber: cancelOrderNum,
    })

    return apiOk({ order: updated, action: 'cancelled' })
  }

  const prevReturnStatus = String(
    (order.returnRequest as Record<string, unknown> | undefined)?.status ?? 'none',
  )

  // Enforce 14-day return window when delivered
  if (status === 'delivered') {
    const deliveredAtRaw = (order.shipment as Record<string, unknown> | undefined)?.deliveredAt
    if (typeof deliveredAtRaw === 'string' && deliveredAtRaw) {
      const deliveredTs = Date.parse(deliveredAtRaw)
      const daysSince = (Date.now() - deliveredTs) / 86_400_000
      if (Number.isFinite(deliveredTs) && daysSince > 14) {
        return apiError(
          'RETURN_WINDOW_EXPIRED',
          'The 14-day return & exchange window from delivery has closed for this order.',
          409,
        )
      }
    }
  }

  // Otherwise open a return/exchange/store-credit request for support review
  const updated = await payload.update({
    collection: 'orders',
    id: String(order.id),
    overrideAccess: true,
    data: {
      status: 'return_requested',
      returnRequest: {
        status: 'requested',
        resolutionType: validation.data.resolutionType,
        reason: validation.data.reason,
        requestedAt: new Date().toISOString(),
        requestedItems: validation.data.requestedItems ?? [],
        photoUrls: (validation.data.photoUrls ?? []).map((url) => ({ url })),
      },
    },
  })

  if (prevReturnStatus !== 'requested') {
    const storeCtx = await buildEmailStoreContext()
    const returnOrderNum = String(order.orderNumber)
    const renderedReturn = renderReturnUpdateEmail(
      updated as unknown as EmailOrderSnapshot,
      storeCtx,
      { returnStatus: 'requested', reason: validation.data.reason },
    )
    await sendTransactionalEmail({
      to: String(order.email),
      subject: renderedReturn.subject,
      html: renderedReturn.html,
      text: renderedReturn.text,
      idempotencyKey: `return-update:${returnOrderNum}:requested`,
      eventType: 'return_update',
      orderNumber: returnOrderNum,
    })
  }

  return apiOk({ order: updated, action: 'return_requested' })
}
