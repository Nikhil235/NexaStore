import 'server-only'
import crypto from 'crypto'
import { extractRelationId } from '@/access/roles'
import { getPayloadClient } from '@/lib/payload'
import { getCachedStoreSettings } from './cache'
import { runInBackground } from './background'
import { buildEmailStoreContext, sendTransactionalEmail } from './email'
import {
  renderOrderConfirmationEmail,
  renderPaymentFailedEmail,
  renderRefundProcessedEmail,
  type EmailOrderSnapshot,
} from './email-templates'
import {
  commitOrderReservations,
  getRawSqlClient,
  linkReservationsToOrder,
  releaseOrderReservations,
  reserveStockForOrder,
  restockOrderItems,
} from './inventory'
import {
  assertOrderStatusTransition,
  canTransitionOrderStatus,
  type OrderStatus,
} from './order-state'
import {
  verifyGatewayWebhookSignature,
  verifyRazorpayPaymentSignature,
} from './payment-crypto'
import { restoreOrderCredits } from './credits'
import { formatINR } from './pricing'
import { sendMetaCapiPurchase } from './meta-capi'
import { sendWhatsAppMessage } from './whatsapp'

export type ActivePaymentProvider = 'demo_gateway' | 'razorpay' | 'stripe' | 'cod'

export { verifyRazorpayPaymentSignature }

export interface ClientCheckoutConfig {
  provider: ActivePaymentProvider
  keyId: string | null
  razorpayOrderId: string | null
  clientSecret?: string | null
  amountPaise: number
  currency: 'INR'
  orderNumber: string
  demoEnabled: boolean
}

export function isDemoPaymentsEnabled(): boolean {
  return process.env.DEMO_PAYMENTS === 'true'
}

export function detectOnlineProvider(): 'razorpay' | 'stripe' | 'demo_gateway' {
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    return 'razorpay'
  }
  if (process.env.STRIPE_SECRET_KEY) {
    return 'stripe'
  }
  return 'demo_gateway'
}

function resolvePublicRazorpayKeyId(): string | null {
  const explicitPublic = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim()
  if (explicitPublic && (explicitPublic.startsWith('rzp_test_') || explicitPublic.startsWith('rzp_live_'))) {
    return explicitPublic
  }
  const serverKeyId = process.env.RAZORPAY_KEY_ID?.trim()
  if (serverKeyId && (serverKeyId.startsWith('rzp_test_') || serverKeyId.startsWith('rzp_live_'))) {
    return serverKeyId
  }
  return explicitPublic || serverKeyId || null
}

export function buildClientCheckoutConfig(params: {
  provider: ActivePaymentProvider
  providerPaymentIntentId: string
  gatewayOrderId?: string | null
  clientSecret?: string | null
  amountInr: number
  orderNumber: string
}): ClientCheckoutConfig {
  const base: ClientCheckoutConfig = {
    provider: params.provider,
    keyId: params.provider === 'razorpay' ? resolvePublicRazorpayKeyId() : null,
    razorpayOrderId:
      params.provider === 'razorpay'
        ? (params.gatewayOrderId ?? params.providerPaymentIntentId)
        : null,
    amountPaise: Math.round(params.amountInr * 100),
    currency: 'INR',
    orderNumber: params.orderNumber,
    demoEnabled: params.provider === 'demo_gateway' && isDemoPaymentsEnabled(),
  }
  if (params.provider === 'stripe' && params.clientSecret) {
    base.clientSecret = params.clientSecret
  }
  return base
}

export async function initializeGatewayPayment(params: {
  orderId: string
  orderNumber: string
  amountInr: number
  method: 'upi' | 'card' | 'netbanking' | 'cod'
  email: string
  idempotencyKey?: string
  receipt?: string
  preferredProvider?: 'demo_gateway' | 'razorpay'
}): Promise<{
  provider: ActivePaymentProvider
  providerPaymentIntentId: string
  clientSecret?: string
  gatewayOrderId?: string
  mode: 'live_or_test_api' | 'demo_adapter' | 'cod'
}> {
  if (params.method === 'cod') {
    return {
      provider: 'cod',
      providerPaymentIntentId: `cod_${params.orderNumber.toLowerCase()}`,
      mode: 'cod',
    }
  }

  const allowQaOverride =
    process.env.NODE_ENV !== 'production' && process.env.QA_E2E_ISOLATED === 'true'
  const provider =
    allowQaOverride && params.preferredProvider
      ? params.preferredProvider
      : allowQaOverride && process.env.QA_DEFAULT_PROVIDER === 'demo_gateway'
        ? 'demo_gateway'
        : detectOnlineProvider()
  const amountPaise = Math.round(params.amountInr * 100)

  // Razorpay Orders API integration (key secret stays strictly server-side)
  const razorpayApiBase =
    process.env.RAZORPAY_API_BASE_URL?.trim().replace(/\/$/, '') || 'https://api.razorpay.com'
  if (provider === 'razorpay' && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    const auth = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`,
    ).toString('base64')
    const res = await fetch(`${razorpayApiBase}/v1/orders`, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: (params.receipt ?? params.orderNumber).slice(0, 40),
        notes: {
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          email: params.email,
          ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        },
      }),
    })
    if (!res.ok) {
      const errBody = await res.text().catch(() => '')
      throw new Error(`Razorpay order creation failed (${res.status}): ${errBody.slice(0, 180)}`)
    }
    const data = (await res.json()) as { id: string }
    return {
      provider: 'razorpay',
      providerPaymentIntentId: data.id,
      gatewayOrderId: data.id,
      mode: 'live_or_test_api',
    }
  }

  // Stripe India PaymentIntents API integration
  if (provider === 'stripe' && process.env.STRIPE_SECRET_KEY) {
    const form = new URLSearchParams({
      amount: String(amountPaise),
      currency: 'inr',
      'metadata[orderId]': params.orderId,
      'metadata[orderNumber]': params.orderNumber,
      receipt_email: params.email,
      'automatic_payment_methods[enabled]': 'true',
    })
    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': params.idempotencyKey ? `pi_${params.idempotencyKey}` : `pi_${params.orderNumber}`,
      },
      body: form.toString(),
    })
    if (!res.ok) {
      throw new Error(`Stripe PaymentIntent creation failed (${res.status})`)
    }
    const data = (await res.json()) as { id: string; client_secret?: string }
    return {
      provider: 'stripe',
      providerPaymentIntentId: data.id,
      clientSecret: data.client_secret,
      mode: 'live_or_test_api',
    }
  }

  if (!isDemoPaymentsEnabled()) {
    throw new Error('No online payment gateway is configured and demo payments are disabled.')
  }

  // Interactive Demo / Test Payment Adapter (active when DEMO_PAYMENTS=true)
  return {
    provider: 'demo_gateway',
    providerPaymentIntentId: `nxpay_${params.orderNumber.toLowerCase()}_${crypto.randomBytes(4).toString('hex')}`,
    mode: 'demo_adapter',
  }
}

export function verifyWebhookSignature(params: {
  provider: 'stripe' | 'razorpay' | 'demo_gateway'
  rawBody: string
  signatureHeader: string | null
}): boolean {
  return verifyGatewayWebhookSignature(params)
}

async function findMatchingPaymentDoc(
  orderId: string,
  providerPaymentIntentId?: string,
): Promise<Record<string, unknown> | undefined> {
  const payload = await getPayloadClient()
  const paymentsRes = await payload.find({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    sort: '-createdAt',
    limit: 10,
    where: { order: { equals: orderId } },
  })
  const docs = paymentsRes.docs as unknown as Array<Record<string, unknown>>
  if (providerPaymentIntentId) {
    const exact = docs.find(
      (d) =>
        d.providerPaymentIntentId === providerPaymentIntentId ||
        d.gatewayOrderId === providerPaymentIntentId,
    )
    if (exact) return exact
  }
  return docs[0]
}

export async function reconcilePaymentSucceeded(params: {
  orderId: string
  providerPaymentIntentId?: string
  gatewayPaymentId?: string
  cartId?: string | null
  expectedAmountPaise?: number | null
  expectedCurrency?: string | null
  metadata?: Record<string, unknown>
  preloadedOrder?: Record<string, unknown>
  preloadedPayment?: Record<string, unknown> | null
}) {
  const payload = await getPayloadClient()
  const order =
    params.preloadedOrder ??
    ((await payload.findByID({
      collection: 'orders',
      id: params.orderId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>)

  if (order.paymentStatus === 'paid') {
    return order
  }

  const orderNumber = String(order.orderNumber)
  if (params.expectedCurrency && params.expectedCurrency.toUpperCase() !== 'INR') {
    throw new Error(`Currency mismatch for ${orderNumber}: expected INR`)
  }
  if (typeof params.expectedAmountPaise === 'number' && params.expectedAmountPaise > 0) {
    const orderAmountPaise = Math.round(Number(order.grandTotal ?? 0) * 100)
    if (params.expectedAmountPaise !== orderAmountPaise) {
      throw new Error(
        `Payment amount mismatch for ${orderNumber}: expected ${orderAmountPaise} paise, got ${params.expectedAmountPaise}`,
      )
    }
  }

  const currentStatus = String(order.status ?? 'pending_payment') as OrderStatus
  const priorPaymentStatus = String(order.paymentStatus ?? 'pending')
  assertOrderStatusTransition(currentStatus, 'confirmed')

  // Atomically claim order BEFORE any delayed re-reservation / commit so concurrent handlers cannot double-decrement
  const sqlClient = getRawSqlClient(payload)
  if (sqlClient) {
    const claim = await sqlClient.execute({
      sql: `UPDATE orders
            SET status = 'confirmed', payment_status = 'paid', updated_at = ?
            WHERE id = ? AND payment_status != 'paid' AND status IN ('pending_payment', 'payment_failed')`,
      args: [new Date().toISOString(), String(order.id)],
    })
    if ((claim.rowsAffected ?? 0) !== 1) {
      return (await payload.findByID({
        collection: 'orders',
        id: String(order.id),
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
    }
  }

  // Parallel read: active reservations (limit 100 so we don't re-query during commit), settings, and payment doc
  const [activeRes, settings, paymentDoc] = await Promise.all([
    payload.find({
      collection: 'stock-reservations',
      overrideAccess: true,
      depth: 0,
      limit: 100,
      where: {
        and: [{ order: { equals: String(order.id) } }, { status: { equals: 'active' } }],
      },
    }),
    getCachedStoreSettings(),
    params.preloadedPayment !== undefined
      ? Promise.resolve(params.preloadedPayment)
      : findMatchingPaymentDoc(String(order.id), params.providerPaymentIntentId),
  ])

  let needsFreshReservationLookup = false
  if (activeRes.docs.length === 0 && Array.isArray(order.items) && order.items.length > 0) {
    const items = order.items as Array<Record<string, unknown>>
    const reReserved = await reserveStockForOrder({
      orderId: String(order.id),
      orderNumber,
      ttlMinutes: settings.reservationTtlMinutes,
      items: items.map((i) => ({
        variantId: String(extractRelationId(i.variant) ?? ''),
        productId: String(extractRelationId(i.product) ?? ''),
        quantity: Number(i.quantity ?? 1),
        sku: String(i.sku ?? ''),
      })),
    })
    if (!reReserved.ok) {
      if (sqlClient) {
        await sqlClient.execute({
          sql: `UPDATE orders SET status = ?, payment_status = ?, updated_at = ? WHERE id = ?`,
          args: [currentStatus, priorPaymentStatus, new Date().toISOString(), String(order.id)],
        })
      }
      throw new Error(reReserved.message)
    }
    await linkReservationsToOrder(reReserved.reservationIds, String(order.id))
    needsFreshReservationLookup = true
  }

  await commitOrderReservations(
    String(order.id),
    orderNumber,
    needsFreshReservationLookup
      ? undefined
      : (activeRes.docs as unknown as Array<Record<string, unknown>>),
  )

  // Create/ensure fulfillment shipment record strictly after verified payment
  const existingShipment =
    order.shipment && typeof order.shipment === 'object'
      ? (order.shipment as Record<string, unknown>)
      : null
  const shippingMethod = order.shippingMethod === 'express' ? 'express' : 'standard'
  const carrier: 'BlueDart' | 'Delhivery' =
    shippingMethod === 'express' ? 'BlueDart' : 'Delhivery'
  const fulfillmentPatch = !existingShipment?.carrier
    ? {
        shipment: {
          carrier,
          estimatedDelivery:
            shippingMethod === 'express' ? settings.expressEtaDays : settings.standardEtaDays,
        },
      }
    : {}

  const existingMeta =
    paymentDoc?.metadata && typeof paymentDoc.metadata === 'object'
      ? (paymentDoc.metadata as Record<string, unknown>)
      : {}

  const paymentCartRel = paymentDoc ? extractRelationId(paymentDoc.cart) : null
  const activeResCartRel = activeRes.docs[0]
    ? extractRelationId((activeRes.docs[0] as unknown as Record<string, unknown>).cart)
    : null
  let targetCartId =
    params.cartId ??
    (paymentCartRel ? String(paymentCartRel) : null) ??
    (typeof existingMeta.cartId === 'string' && existingMeta.cartId ? existingMeta.cartId : null) ??
    (activeResCartRel ? String(activeResCartRel) : null)

  if (!targetCartId && needsFreshReservationLookup) {
    const resList = await payload.find({
      collection: 'stock-reservations',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { order: { equals: String(order.id) } },
    })
    const resCart = (resList.docs[0] as unknown as Record<string, unknown> | undefined)?.cart
    if (typeof resCart === 'string') targetCartId = resCart
    else if (resCart && typeof resCart === 'object' && 'id' in resCart) {
      targetCartId = String((resCart as { id: unknown }).id)
    }
  }

  const orderUpdatePromise =
    sqlClient && Object.keys(fulfillmentPatch).length === 0
      ? Promise.resolve({
          ...order,
          status: 'confirmed',
          paymentStatus: 'paid',
        } as Record<string, unknown>)
      : (payload.update({
          collection: 'orders',
          id: String(order.id),
          overrideAccess: true,
          depth: 0,
          data: {
            status: 'confirmed',
            paymentStatus: 'paid',
            ...fulfillmentPatch,
          },
        }) as unknown as Promise<Record<string, unknown>>)

  const paymentUpdatePromise = paymentDoc
    ? payload.update({
        collection: 'payments',
        id: String(paymentDoc.id),
        overrideAccess: true,
        depth: 0,
        data: {
          status: 'succeeded',
          failureReason: null,
          ...(params.gatewayPaymentId ? { gatewayPaymentId: params.gatewayPaymentId } : {}),
          ...(params.metadata ? { metadata: { ...existingMeta, ...params.metadata } } : {}),
        },
      })
    : Promise.resolve()

  const cartClearPromise = targetCartId
    ? payload
        .update({
          collection: 'carts',
          id: targetCartId,
          overrideAccess: true,
          depth: 0,
          data: {
            items: [],
            couponCode: null,
          },
        })
        .catch(() => {})
    : Promise.resolve()

  const couponIncrementPromise =
    typeof order.couponCode === 'string' && order.couponCode
      ? sqlClient
        ? sqlClient
            .execute({
              sql: `UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1, updated_at = ? WHERE code = ?`,
              args: [new Date().toISOString(), order.couponCode],
            })
            .catch(() => {})
        : payload
            .find({
              collection: 'coupons',
              overrideAccess: true,
              depth: 0,
              limit: 1,
              where: { code: { equals: order.couponCode } },
            })
            .then(async (couponRes) => {
              if (couponRes.docs[0]) {
                const c = couponRes.docs[0] as unknown as Record<string, unknown>
                await payload.update({
                  collection: 'coupons',
                  id: String(c.id),
                  overrideAccess: true,
                  depth: 0,
                  data: { usedCount: Number(c.usedCount ?? 0) + 1 },
                })
              }
            })
      : Promise.resolve()

  const [updatedOrder] = await Promise.all([
    orderUpdatePromise,
    paymentUpdatePromise,
    cartClearPromise,
    couponIncrementPromise,
  ])

  await runInBackground(async () => {
    const storeCtx = await buildEmailStoreContext()
    const renderedConfirmed = renderOrderConfirmationEmail(
      updatedOrder as unknown as EmailOrderSnapshot,
      storeCtx,
      { isCod: false },
    )
    await sendTransactionalEmail({
      to: String(updatedOrder.email || order.email),
      subject: renderedConfirmed.subject,
      html: renderedConfirmed.html,
      text: renderedConfirmed.text,
      idempotencyKey: `order-confirmed:${orderNumber}`,
      eventType: 'order_confirmed',
      orderNumber,
    })

    const customerPhone = String(updatedOrder.phone || order.phone || '')
    if (customerPhone) {
      void sendWhatsAppMessage({
        to: customerPhone,
        templateKey: 'order_confirmed',
        orderNumber,
        dedupeKey: `wa-confirmed:${orderNumber}`,
        text: `NexaStore: Order ${orderNumber} (${formatINR(Number(updatedOrder.grandTotal ?? order.grandTotal ?? 0))}) is confirmed!`,
      })
    }
    void sendMetaCapiPurchase({
      orderNumber,
      email: String(updatedOrder.email || order.email || ''),
      phone: customerPhone,
      grandTotal: Number(updatedOrder.grandTotal ?? order.grandTotal ?? 0),
    })
  })

  return updatedOrder
}

export async function reconcilePaymentFailed(params: {
  orderId: string
  failureReason: string
  markCancelled?: boolean
  providerPaymentIntentId?: string
  gatewayPaymentId?: string
  metadata?: Record<string, unknown>
}) {
  const payload = await getPayloadClient()
  const order = (await payload.findByID({
    collection: 'orders',
    id: params.orderId,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const currentStatus = String(order.status ?? 'pending_payment') as OrderStatus
  if (
    order.paymentStatus === 'paid' ||
    order.paymentStatus === 'refunded' ||
    !canTransitionOrderStatus(currentStatus, 'payment_failed')
  ) {
    return order
  }

  const updatedOrder = (await payload.update({
    collection: 'orders',
    id: String(order.id),
    overrideAccess: true,
    data: {
      status: 'payment_failed',
      paymentStatus: 'failed',
    },
  })) as unknown as Record<string, unknown>

  const paymentDoc = await findMatchingPaymentDoc(String(order.id), params.providerPaymentIntentId)
  const existingMeta =
    paymentDoc?.metadata && typeof paymentDoc.metadata === 'object'
      ? (paymentDoc.metadata as Record<string, unknown>)
      : {}

  if (paymentDoc) {
    await payload.update({
      collection: 'payments',
      id: String(paymentDoc.id),
      overrideAccess: true,
      data: {
        status: params.markCancelled ? 'cancelled' : 'failed',
        failureReason: params.failureReason,
        ...(params.gatewayPaymentId ? { gatewayPaymentId: params.gatewayPaymentId } : {}),
        ...(params.metadata ? { metadata: { ...existingMeta, ...params.metadata } } : {}),
      },
    })
  }

  await releaseOrderReservations(
    String(order.id),
    String(order.orderNumber),
    `Payment ${params.markCancelled ? 'cancelled' : 'failed'} (${params.failureReason}); stock reservation released for retry`,
  )
  await restoreOrderCredits(String(order.id), params.failureReason)

  if (!params.markCancelled) {
    const orderNumber = String(updatedOrder.orderNumber || order.orderNumber)
    const attemptRef = String(
      params.gatewayPaymentId ||
        params.providerPaymentIntentId ||
        paymentDoc?.id ||
        'attempt',
    )
    const storeCtx = await buildEmailStoreContext()
    const renderedFailed = renderPaymentFailedEmail(
      updatedOrder as unknown as EmailOrderSnapshot,
      storeCtx,
      { reason: params.failureReason },
    )
    await sendTransactionalEmail({
      to: String(updatedOrder.email || order.email),
      subject: renderedFailed.subject,
      html: renderedFailed.html,
      text: renderedFailed.text,
      idempotencyKey: `payment-failed:${orderNumber}:${attemptRef}`,
      eventType: 'payment_failed',
      orderNumber,
    })
  }

  return updatedOrder
}

export async function reconcilePaymentRefunded(params: {
  orderId: string
  refundAmountInr?: number | null
  gatewayRefundId?: string | null
  metadata?: Record<string, unknown>
}) {
  const payload = await getPayloadClient()
  const order = (await payload.findByID({
    collection: 'orders',
    id: params.orderId,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  if (order.paymentStatus === 'refunded' || order.status === 'refunded') {
    return order
  }

  const paymentDoc = await findMatchingPaymentDoc(String(order.id))
  const existingMeta =
    paymentDoc?.metadata && typeof paymentDoc.metadata === 'object'
      ? (paymentDoc.metadata as Record<string, unknown>)
      : {}
  const processedRefundIds = Array.isArray(existingMeta.processedRefundIds)
    ? existingMeta.processedRefundIds.map((id) => String(id))
    : []

  if (params.gatewayRefundId && processedRefundIds.includes(params.gatewayRefundId)) {
    return order
  }

  const currentStatus = String(order.status ?? 'confirmed') as OrderStatus
  const grandTotal = Number(order.grandTotal ?? 0)
  const previousRefunded = Number(paymentDoc?.refundedAmount ?? 0)
  const incrementAmt =
    typeof params.refundAmountInr === 'number' && params.refundAmountInr > 0
      ? params.refundAmountInr
      : Math.max(0, grandTotal - previousRefunded)
  const cumulativeRefunded = Math.min(
    grandTotal,
    Math.round((previousRefunded + incrementAmt) * 100) / 100,
  )
  const isPartial = cumulativeRefunded > 0 && cumulativeRefunded < grandTotal

  if (!isPartial && !canTransitionOrderStatus(currentStatus, 'refunded')) {
    throw new Error(`Cannot refund order ${String(order.orderNumber)} from status "${currentStatus}"`)
  }

  const sqlClient = getRawSqlClient(payload)
  if (!isPartial && sqlClient) {
    const claim = await sqlClient.execute({
      sql: `UPDATE orders
            SET status = 'refunded', payment_status = 'refunded', fulfillment_status = 'returned', updated_at = ?
            WHERE id = ? AND payment_status != 'refunded' AND status != 'refunded'`,
      args: [new Date().toISOString(), String(order.id)],
    })
    if ((claim.rowsAffected ?? 0) !== 1) {
      return (await payload.findByID({
        collection: 'orders',
        id: String(order.id),
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
    }
  }

  const updatedOrder =
    !isPartial && sqlClient
      ? ((await payload.findByID({
          collection: 'orders',
          id: String(order.id),
          overrideAccess: true,
          depth: 0,
        })) as unknown as Record<string, unknown>)
      : ((await payload.update({
          collection: 'orders',
          id: String(order.id),
          overrideAccess: true,
          data: {
            status: isPartial ? currentStatus : 'refunded',
            paymentStatus: isPartial ? 'partially_refunded' : 'refunded',
            ...(isPartial ? {} : { fulfillmentStatus: 'returned' }),
          },
        })) as unknown as Record<string, unknown>)

  const nextRefundIds = params.gatewayRefundId
    ? [...processedRefundIds, params.gatewayRefundId]
    : processedRefundIds

  if (paymentDoc) {
    await payload.update({
      collection: 'payments',
      id: String(paymentDoc.id),
      overrideAccess: true,
      data: {
        status: isPartial ? 'partially_refunded' : 'refunded',
        refundedAmount: cumulativeRefunded,
        metadata: {
          ...existingMeta,
          processedRefundIds: nextRefundIds,
          ...(params.gatewayRefundId ? { gatewayRefundId: params.gatewayRefundId } : {}),
          ...(params.metadata ?? {}),
        },
      },
    })
  }

  const settings = await getCachedStoreSettings()
  if (!isPartial && settings.restoreInventoryOnRefund && Array.isArray(order.items)) {
    await restockOrderItems({
      orderNumber: String(order.orderNumber),
      items: order.items as Array<{ variant?: unknown; product?: unknown; quantity?: number }>,
      reason: 'refund_restock',
    })
  }

  const storeCtx = await buildEmailStoreContext()
  const refundOrderNumber = String(updatedOrder.orderNumber || order.orderNumber)
  const refundRef = params.gatewayRefundId || `cum-${cumulativeRefunded}`
  const renderedRefund = renderRefundProcessedEmail(
    updatedOrder as unknown as EmailOrderSnapshot,
    storeCtx,
    {
      refundAmount: incrementAmt,
      isPartial,
      referenceId: params.gatewayRefundId || undefined,
    },
  )
  await sendTransactionalEmail({
    to: String(updatedOrder.email || order.email),
    subject: renderedRefund.subject,
    html: renderedRefund.html,
    text: renderedRefund.text,
    idempotencyKey: `refund-processed:${refundOrderNumber}:${refundRef}`,
    eventType: 'refund_processed',
    orderNumber: refundOrderNumber,
  })

  return updatedOrder
}

export async function executeGatewayRefund(params: {
  provider: ActivePaymentProvider | string
  providerPaymentId?: string | null
  amountInr: number
  orderNumber: string
  reason?: string
}): Promise<{
  ok: boolean
  refundId: string
  status: string
  mode: 'live_api' | 'demo_adapter' | 'manual_cod'
}> {
  const cleanAmt = Math.max(1, Math.round(params.amountInr))
  const payId = params.providerPaymentId?.trim() || ''

  const razorpayApiBase =
    process.env.RAZORPAY_API_BASE_URL?.trim().replace(/\/$/, '') || 'https://api.razorpay.com'
  if (
    params.provider === 'razorpay' &&
    payId.startsWith('pay_') &&
    process.env.RAZORPAY_KEY_ID?.trim() &&
    process.env.RAZORPAY_KEY_SECRET?.trim()
  ) {
    const auth = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID.trim()}:${process.env.RAZORPAY_KEY_SECRET.trim()}`,
    ).toString('base64')
    const res = await fetch(`${razorpayApiBase}/v1/payments/${encodeURIComponent(payId)}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: cleanAmt * 100,
        speed: 'normal',
        notes: {
          orderNumber: params.orderNumber,
          reason: (params.reason || 'Admin refund').slice(0, 120),
        },
      }),
      signal: AbortSignal.timeout(8000),
    })
    const json = (await res.json()) as { id?: string; status?: string; error?: { description?: string } }
    if (!res.ok || !json.id) {
      throw new Error(json?.error?.description || `Razorpay refund failed (${res.status}).`)
    }
    return {
      ok: true,
      refundId: json.id,
      status: json.status || 'processed',
      mode: 'live_api',
    }
  }

  if (
    params.provider === 'stripe' &&
    payId.startsWith('pi_') &&
    process.env.STRIPE_SECRET_KEY?.trim()
  ) {
    const body = new URLSearchParams({
      payment_intent: payId,
      amount: String(cleanAmt * 100),
    })
    const res = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY.trim()}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
    })
    const json = (await res.json()) as { id?: string; status?: string; error?: { message?: string } }
    if (!res.ok || !json.id) {
      throw new Error(json?.error?.message || `Stripe refund failed (${res.status}).`)
    }
    return {
      ok: true,
      refundId: json.id,
      status: json.status || 'succeeded',
      mode: 'live_api',
    }
  }

  return {
    ok: true,
    refundId: `rfnd_${params.provider === 'cod' ? 'cod' : 'demo'}_${crypto.randomBytes(6).toString('hex')}`,
    status: 'processed',
    mode: params.provider === 'cod' ? 'manual_cod' : 'demo_adapter',
  }
}

export async function reconcileMissedRazorpayWebhook(params: {
  orderId: string
  razorpayOrderId: string
}): Promise<{
  outcome: 'captured' | 'failed' | 'pending' | 'already_paid'
  order: Record<string, unknown>
}> {
  const payload = await getPayloadClient()
  const order = (await payload.findByID({
    collection: 'orders',
    id: params.orderId,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  if (order.paymentStatus === 'paid') {
    return { outcome: 'already_paid', order }
  }

  const keyId = process.env.RAZORPAY_KEY_ID?.trim()
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim()
  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials are required to reconcile missed webhooks.')
  }

  const razorpayApiBase =
    process.env.RAZORPAY_API_BASE_URL?.trim().replace(/\/$/, '') || 'https://api.razorpay.com'
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const res = await fetch(
    `${razorpayApiBase}/v1/orders/${encodeURIComponent(params.razorpayOrderId)}/payments`,
    {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(10_000),
    },
  )

  if (!res.ok) {
    throw new Error(`Razorpay payments lookup failed (${res.status}).`)
  }

  const json = (await res.json()) as {
    items?: Array<{
      id?: string
      status?: string
      amount?: number
      currency?: string
      error_description?: string | null
    }>
  }
  const items = Array.isArray(json.items) ? json.items : []
  const captured = items.find((item) => item.status === 'captured')
  if (captured?.id) {
    const updated = await reconcilePaymentSucceeded({
      orderId: String(order.id),
      providerPaymentIntentId: params.razorpayOrderId,
      gatewayPaymentId: captured.id,
      expectedAmountPaise: typeof captured.amount === 'number' ? captured.amount : undefined,
      expectedCurrency: captured.currency ?? undefined,
      metadata: {
        reconciledVia: 'missed_webhook_poll',
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: captured.id,
        reconciledAt: new Date().toISOString(),
      },
    })
    return { outcome: 'captured', order: updated }
  }

  const hasPending = items.some((item) => item.status === 'created' || item.status === 'authorized')
  const failedItem = items.find((item) => item.status === 'failed')
  if (!hasPending && failedItem && order.status === 'pending_payment') {
    const updated = await reconcilePaymentFailed({
      orderId: String(order.id),
      providerPaymentIntentId: params.razorpayOrderId,
      gatewayPaymentId: failedItem.id,
      failureReason: failedItem.error_description || 'Razorpay payment failed during reconciliation',
      metadata: {
        reconciledVia: 'missed_webhook_poll',
      },
    })
    return { outcome: 'failed', order: updated }
  }

  return { outcome: 'pending', order }
}
