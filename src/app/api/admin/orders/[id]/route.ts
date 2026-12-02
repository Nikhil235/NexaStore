import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { extractRelationId } from '@/access/roles'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { adminOrderUpdateSchema } from '@/lib/validation/schemas'
import { writeAuditLog } from '@/lib/commerce/audit'
import {
  getRawSqlClient,
  releaseOrderReservations,
  restockOrderItems,
} from '@/lib/commerce/inventory'
import { restoreOrderCredits } from '@/lib/commerce/credits'
import { assertOrderStatusTransition, type OrderStatus } from '@/lib/commerce/order-state'
import { getCachedStoreSettings } from '@/lib/commerce/cache'
import { buildEmailStoreContext, sendTransactionalEmail } from '@/lib/commerce/email'
import { executeGatewayRefund } from '@/lib/commerce/payments'
import { buildCarrierTrackingUrl } from '@/lib/commerce/shipping'
import {
  renderOrderCancelledEmail,
  renderOrderDeliveredEmail,
  renderRefundProcessedEmail,
  renderReturnUpdateEmail,
  renderShipmentDispatchedEmail,
  type EmailOrderSnapshot,
} from '@/lib/commerce/email-templates'
import { CACHE_TAGS, safeRevalidatePath, safeRevalidateTag } from '@/hooks/revalidate'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'orders:read')) {
    return apiError('FORBIDDEN', 'Order read permissions required.', 403)
  }

  const { id } = await context.params
  const payload = await getPayloadClient()

  try {
    const [order, paymentsRes, reservationsRes, settings] = await Promise.all([
      payload.findByID({
        collection: 'orders',
        id,
        user: user as never,
        overrideAccess: false,
        depth: 0,
      }),
      payload.find({
        collection: 'payments',
        user: user as never,
        overrideAccess: false,
        depth: 0,
        limit: 20,
        sort: '-createdAt',
        where: { order: { equals: id } },
      }),
      payload.find({
        collection: 'stock-reservations',
        overrideAccess: true,
        depth: 1,
        limit: 50,
        where: { order: { equals: id } },
      }),
      getCachedStoreSettings(),
    ])

    return apiOk({
      order,
      payments: paymentsRes.docs,
      reservations: reservationsRes.docs,
      storeSettings: {
        storeName: settings.storeName,
        storeGstin: settings.storeGstin,
        warehouseAddress: settings.warehouseAddress,
      },
    })
  } catch {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'orders:fulfill')) {
    return apiError('FORBIDDEN', 'Order management permissions required.', 403)
  }

  const { id } = await context.params
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = adminOrderUpdateSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid order update payload.',
      422,
      formatZodError(validation.error),
    )
  }

  const data = validation.data
  if ((data.action === 'refund' || data.action === 'cancel') && !hasPermission(user.role, 'orders:refund')) {
    return apiError(
      'FORBIDDEN',
      'Only Store Admin or Super Admin can cancel or refund orders.',
      403,
    )
  }

  const payload = await getPayloadClient()
  let existing: Record<string, unknown>
  try {
    existing = (await payload.findByID({
      collection: 'orders',
      id,
      user: user as never,
      overrideAccess: false,
      depth: 0,
    })) as unknown as Record<string, unknown>
  } catch {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }

  const settings = await getCachedStoreSettings()
  const orderNumber = String(existing.orderNumber)
  const currentStatus = String(existing.status ?? 'pending_payment') as OrderStatus
  const existingShipment = (existing.shipment as Record<string, unknown> | undefined) ?? {}

  const targetStatus: OrderStatus | undefined =
    data.action === 'refund'
      ? 'refunded'
      : data.action === 'cancel'
        ? 'cancelled'
        : (data.status as OrderStatus | undefined)

  if (targetStatus) {
    try {
      assertOrderStatusTransition(currentStatus, targetStatus)
    } catch (err) {
      return apiError(
        'INVALID_TRANSITION',
        err instanceof Error ? err.message : 'Invalid order status transition.',
        409,
      )
    }
  }

  let gatewayRefundRef: string | undefined
  let preloadedPaymentDoc: Record<string, unknown> | null = null
  let capturedGatewayAmount = Math.max(0, Number(existing.grandTotal ?? 0))

  if (data.action === 'refund') {
    const payLookup = await payload.find({
      collection: 'payments',
      overrideAccess: true,
      sort: '-createdAt',
      limit: 1,
      where: { order: { equals: id } },
    })
    preloadedPaymentDoc = (payLookup.docs[0] as unknown as Record<string, unknown>) ?? null
    if (preloadedPaymentDoc && typeof preloadedPaymentDoc.amount === 'number') {
      capturedGatewayAmount = Math.max(0, Number(preloadedPaymentDoc.amount))
    }
  }

  const requestedRefund =
    data.action === 'refund'
      ? data.refundAmount && data.refundAmount > 0
        ? data.refundAmount
        : capturedGatewayAmount
      : 0
  const refundAmtResolved = Math.min(requestedRefund, capturedGatewayAmount)

  // Atomically claim terminal transitions (cancel/refund) BEFORE calling any payment gateway
  const sqlClient = getRawSqlClient(payload)
  if ((data.action === 'refund' || data.action === 'cancel') && targetStatus && targetStatus !== currentStatus) {
    if (sqlClient) {
      const claim = await sqlClient.execute({
        sql: `UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?`,
        args: [targetStatus, new Date().toISOString(), id, currentStatus],
      })
      if ((claim.rowsAffected ?? 0) !== 1) {
        return apiError(
          'INVALID_TRANSITION',
          `Order ${orderNumber} was already transitioned by a concurrent request.`,
          409,
        )
      }
    }
  }

  if (data.action === 'refund') {
    if (data.refundDestination === 'store_credit') {
      gatewayRefundRef = `STORE_CREDIT_${orderNumber}`
    } else if (refundAmtResolved === 0) {
      gatewayRefundRef = `CREDITS_RESTORED_${orderNumber}`
    } else {
      try {
        const gatewayRes = await executeGatewayRefund({
          provider: String(preloadedPaymentDoc?.provider || existing.paymentMethod || 'demo_gateway'),
          providerPaymentId:
            typeof preloadedPaymentDoc?.gatewayPaymentId === 'string' && preloadedPaymentDoc.gatewayPaymentId
              ? preloadedPaymentDoc.gatewayPaymentId
              : typeof preloadedPaymentDoc?.providerPaymentIntentId === 'string'
                ? preloadedPaymentDoc.providerPaymentIntentId
                : null,
          amountInr: refundAmtResolved,
          orderNumber,
          reason: data.resolutionNote || 'Admin refund',
        })
        gatewayRefundRef = gatewayRes.refundId
      } catch (err) {
        if (sqlClient && targetStatus && targetStatus !== currentStatus) {
          await sqlClient
            .execute({
              sql: `UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?`,
              args: [currentStatus, new Date().toISOString(), id, targetStatus],
            })
            .catch(() => null)
        }
        return apiError(
          'GATEWAY_REFUND_FAILED',
          err instanceof Error ? err.message : 'Payment gateway rejected the refund request.',
          502,
        )
      }
    }
  }

  const updatePayload: Record<string, unknown> = {}
  const existingReturn = (existing.returnRequest as Record<string, unknown> | undefined) ?? {}
  let auditAction = 'order.update'
  let summary = `Updated order ${orderNumber}`
  let refundEmailDetails: { amount: number; isPartial: boolean; referenceId?: string } | null = null

  if (data.action === 'refund') {
    auditAction = 'order.refund'
    const refundAmt = refundAmtResolved
    const isPartial = capturedGatewayAmount > 0 && refundAmt < capturedGatewayAmount
    const creditNoteNumber = `NX-CN-${new Date().getFullYear()}-${orderNumber.slice(-6)}`
    updatePayload.status = 'refunded'
    updatePayload.paymentStatus = isPartial ? 'partially_refunded' : 'refunded'
    updatePayload.fulfillmentStatus = 'returned'
    updatePayload.creditNoteNumber = creditNoteNumber
    updatePayload.returnRequest = {
      ...existingReturn,
      status: 'completed',
      resolutionType: data.refundDestination === 'store_credit' ? 'store_credit' : 'refund',
      resolutionNote:
        data.resolutionNote ||
        `Refund of ₹${refundAmt} issued via ${data.refundDestination === 'store_credit' ? 'Instant Store Credit' : gatewayRefundRef || 'payment gateway'} by ${user.name}`,
    }
    summary = `Issued ${isPartial ? 'partial' : 'full'} refund (₹${refundAmt}) for ${orderNumber} [${data.refundDestination || 'original'}]`

    if (data.refundDestination === 'store_credit') {
      const ownerId = extractRelationId(existing.user)
      if (ownerId) {
        const uDoc = (await payload.findByID({
          collection: 'users',
          id: String(ownerId),
          overrideAccess: true,
          depth: 0,
        })) as unknown as Record<string, unknown>
        await payload.update({
          collection: 'users',
          id: String(ownerId),
          overrideAccess: true,
          data: {
            storeCreditBalance: Number(uDoc.storeCreditBalance ?? 0) + refundAmt,
          },
        })
      }
    }

    if (preloadedPaymentDoc) {
      const prevMeta =
        preloadedPaymentDoc.metadata && typeof preloadedPaymentDoc.metadata === 'object'
          ? (preloadedPaymentDoc.metadata as Record<string, unknown>)
          : {}
      await payload.update({
        collection: 'payments',
        id: String(preloadedPaymentDoc.id),
        overrideAccess: true,
        data: {
          status: isPartial ? 'partially_refunded' : 'refunded',
          refundedAmount: refundAmt,
          metadata: {
            ...prevMeta,
            ...(gatewayRefundRef ? { gatewayRefundId: gatewayRefundRef } : {}),
            refundDestination: data.refundDestination || 'original',
            creditNoteNumber,
          },
        },
      })
    }

    const shouldRestock = data.restoreStock ?? settings.restoreInventoryOnRefund
    if (shouldRestock && currentStatus !== 'refunded' && Array.isArray(existing.items)) {
      await restockOrderItems({
        orderNumber,
        items: existing.items as Array<{ variant?: unknown; product?: unknown; quantity?: number }>,
        reason: 'refund_restock',
        actorId: user.id,
      })
    }

    if (!isPartial) {
      await restoreOrderCredits(id, `Admin refunded ${orderNumber}`)
    }

    refundEmailDetails = { amount: refundAmt, isPartial, referenceId: gatewayRefundRef }
  } else if (data.action === 'cancel') {
    auditAction = 'order.cancel'
    updatePayload.status = 'cancelled'
    if (data.resolutionNote) {
      updatePayload.returnRequest = {
        ...existingReturn,
        status: existingReturn.status && existingReturn.status !== 'none' ? existingReturn.status : 'approved',
        resolutionNote: data.resolutionNote,
      }
    }
    summary = `Cancelled order ${orderNumber}`
    if (currentStatus === 'pending_payment' || currentStatus === 'payment_failed') {
      await releaseOrderReservations(id, orderNumber, `Admin cancelled ${orderNumber}`)
    } else if (currentStatus !== 'cancelled' && Array.isArray(existing.items)) {
      await restockOrderItems({
        orderNumber,
        items: existing.items as Array<{ variant?: unknown; product?: unknown; quantity?: number }>,
        reason: 'order_cancelled',
        actorId: user.id,
      })
    }
    await restoreOrderCredits(id, `Admin cancelled ${orderNumber}`)
  } else {
    if (data.status) updatePayload.status = data.status
    if (data.fulfillmentStatus) updatePayload.fulfillmentStatus = data.fulfillmentStatus
    if (data.paymentStatus) updatePayload.paymentStatus = data.paymentStatus
    if (
      data.returnStatus ||
      (data.resolutionNote !== undefined &&
        existingReturn.status &&
        existingReturn.status !== 'none')
    ) {
      updatePayload.returnRequest = {
        ...existingReturn,
        ...(data.returnStatus ? { status: data.returnStatus } : {}),
        ...(data.resolutionNote !== undefined ? { resolutionNote: data.resolutionNote } : {}),
      }
    }
    if (
      data.carrier ||
      data.trackingNumber !== undefined ||
      data.trackingUrl !== undefined ||
      data.estimatedDelivery !== undefined ||
      data.fulfillmentStatus === 'shipped' ||
      data.fulfillmentStatus === 'delivered'
    ) {
      const resolvedCarrier = data.carrier || String(existingShipment.carrier || 'Delhivery')
      const resolvedTrackingNumber =
        data.trackingNumber !== undefined
          ? data.trackingNumber
          : String(existingShipment.trackingNumber || '')
      const explicitTrackingUrl =
        data.trackingUrl !== undefined
          ? data.trackingUrl
          : String(existingShipment.trackingUrl || '')
      const autoTrackingUrl =
        !explicitTrackingUrl.trim() && resolvedTrackingNumber.trim()
          ? buildCarrierTrackingUrl(resolvedCarrier, resolvedTrackingNumber) ?? undefined
          : undefined

      updatePayload.shipment = {
        ...existingShipment,
        ...(data.carrier ? { carrier: data.carrier } : {}),
        ...(data.trackingNumber !== undefined ? { trackingNumber: data.trackingNumber } : {}),
        ...(data.trackingUrl !== undefined
          ? { trackingUrl: data.trackingUrl || autoTrackingUrl || '' }
          : autoTrackingUrl
            ? { trackingUrl: autoTrackingUrl }
            : {}),
        ...(data.estimatedDelivery !== undefined
          ? { estimatedDelivery: data.estimatedDelivery }
          : {}),
        ...(data.fulfillmentStatus === 'shipped' && !existingShipment.shippedAt
          ? { shippedAt: new Date().toISOString() }
          : {}),
        ...(data.fulfillmentStatus === 'delivered' && !existingShipment.deliveredAt
          ? { deliveredAt: new Date().toISOString() }
          : {}),
      }
    }
    if (data.fulfillmentStatus === 'delivered' && existing.paymentMethod === 'cod') {
      updatePayload.paymentStatus = 'cod_collected'
    }
    summary = `Updated ${orderNumber} -> status=${data.status ?? existing.status}, fulfillment=${data.fulfillmentStatus ?? existing.fulfillmentStatus}`
  }

  const updated = await payload.update({
    collection: 'orders',
    id,
    user: user as never,
    overrideAccess: false,
    data: updatePayload,
  })

  const updatedRecord = updated as unknown as Record<string, unknown>
  const recipientEmail = String(updatedRecord.email || existing.email || '')
  if (recipientEmail) {
    const storeCtx = await buildEmailStoreContext()
    const orderSnap = updatedRecord as unknown as EmailOrderSnapshot

    if (data.action === 'refund' && refundEmailDetails) {
      const renderedRefund = renderRefundProcessedEmail(orderSnap, storeCtx, {
        refundAmount: refundEmailDetails.amount,
        isPartial: refundEmailDetails.isPartial,
        referenceId: refundEmailDetails.referenceId,
      })
      await sendTransactionalEmail({
        to: recipientEmail,
        subject: renderedRefund.subject,
        html: renderedRefund.html,
        text: renderedRefund.text,
        idempotencyKey: `refund-processed:${orderNumber}:admin-${refundEmailDetails.amount}`,
        eventType: 'refund_processed',
        orderNumber,
      })
    } else if (data.action === 'cancel' && currentStatus !== 'cancelled') {
      const renderedCancel = renderOrderCancelledEmail(orderSnap, storeCtx, {
        reason: data.resolutionNote || String(existingReturn.reason || ''),
        cancelledBy: 'staff',
      })
      await sendTransactionalEmail({
        to: recipientEmail,
        subject: renderedCancel.subject,
        html: renderedCancel.html,
        text: renderedCancel.text,
        idempotencyKey: `order-cancelled:${orderNumber}`,
        eventType: 'order_cancelled',
        orderNumber,
      })
    } else if (data.action === 'update') {
      const prevStatus = String(existing.status ?? '')
      const nextStatus = String(updatedRecord.status ?? prevStatus)
      const prevFulfillment = String(existing.fulfillmentStatus ?? '')
      const nextFulfillment = String(updatedRecord.fulfillmentStatus ?? prevFulfillment)
      const prevReturnStatus = String(existingReturn.status ?? 'none')
      const nextReturn = (updatedRecord.returnRequest as Record<string, unknown> | undefined) ?? {}
      const nextReturnStatus = String(nextReturn.status ?? prevReturnStatus)

      if (
        (nextFulfillment === 'delivered' && prevFulfillment !== 'delivered') ||
        (nextStatus === 'delivered' && prevStatus !== 'delivered')
      ) {
        const renderedDelivered = renderOrderDeliveredEmail(orderSnap, storeCtx)
        await sendTransactionalEmail({
          to: recipientEmail,
          subject: renderedDelivered.subject,
          html: renderedDelivered.html,
          text: renderedDelivered.text,
          idempotencyKey: `order-delivered:${orderNumber}`,
          eventType: 'order_delivered',
          orderNumber,
        })
      } else if (
        (nextFulfillment === 'shipped' && prevFulfillment !== 'shipped') ||
        (nextStatus === 'shipped' && prevStatus !== 'shipped')
      ) {
        const renderedShipped = renderShipmentDispatchedEmail(orderSnap, storeCtx)
        await sendTransactionalEmail({
          to: recipientEmail,
          subject: renderedShipped.subject,
          html: renderedShipped.html,
          text: renderedShipped.text,
          idempotencyKey: `shipment-dispatched:${orderNumber}`,
          eventType: 'shipment_dispatched',
          orderNumber,
        })
      }

      if (
        nextReturnStatus !== prevReturnStatus &&
        ['requested', 'approved', 'rejected', 'completed'].includes(nextReturnStatus)
      ) {
        const renderedReturn = renderReturnUpdateEmail(orderSnap, storeCtx, {
          returnStatus: nextReturnStatus,
          reason: String(nextReturn.reason || ''),
          resolutionNote: String(nextReturn.resolutionNote || ''),
        })
        await sendTransactionalEmail({
          to: recipientEmail,
          subject: renderedReturn.subject,
          html: renderedReturn.html,
          text: renderedReturn.text,
          idempotencyKey: `return-update:${orderNumber}:${nextReturnStatus}`,
          eventType: 'return_update',
          orderNumber,
        })
      }
    }
  }

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: auditAction,
    entityType: 'orders',
    entityId: orderNumber,
    summary,
    before: {
      status: existing.status,
      paymentStatus: existing.paymentStatus,
      fulfillmentStatus: existing.fulfillmentStatus,
      shipment: existingShipment,
    },
    after: updatePayload,
  })

  safeRevalidatePath('/dashboard')
  safeRevalidatePath('/dashboard/orders')
  if (data.action === 'refund' || data.action === 'cancel') {
    safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  }

  return apiOk({ order: updated })
}
