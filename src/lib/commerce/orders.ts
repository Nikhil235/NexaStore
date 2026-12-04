import 'server-only'
import crypto from 'crypto'
import { extractRelationId } from '@/access/roles'
import { getPayloadClient } from '@/lib/payload'
import { getCachedStoreSettings } from './cache'
import { runInBackground } from './background'
import { hydrateCart } from './cart'
import { buildEmailStoreContext, sendTransactionalEmail } from './email'
import { renderOrderConfirmationEmail, type EmailOrderSnapshot } from './email-templates'
import {
  commitOrderReservations,
  getRawSqlClient,
  linkReservationsToOrder,
  releaseExpiredReservations,
  releaseOrderReservations,
  releaseReservationIds,
  reserveStockForOrder,
} from './inventory'
import { restoreOrderCredits } from './credits'
export { restoreOrderCredits } from './credits'
import {
  buildClientCheckoutConfig,
  initializeGatewayPayment,
  type ActivePaymentProvider,
} from './payments'
import { verifyCodOtpChallenge } from './cod-otp'
import { sendMetaCapiPurchase } from './meta-capi'
import { checkPincodeServiceability, formatINR } from './pricing'
import { sendWhatsAppMessage } from './whatsapp'

export async function generateNextOrderIdentifiers(): Promise<{
  orderNumber: string
  invoiceNumber: string
}> {
  const payload = await getPayloadClient()
  const year = new Date().getFullYear()
  const countRes = await payload.count({
    collection: 'orders',
    overrideAccess: true,
  })
  const seq = 101 + Number(countRes.totalDocs ?? 0)
  const padded = String(seq).padStart(6, '0')
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase()

  const candidateOrder = `NX-${year}-${padded}`
  const existing = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    limit: 1,
    where: { orderNumber: { equals: candidateOrder } },
  })

  if (existing.docs.length === 0) {
    return {
      orderNumber: candidateOrder,
      invoiceNumber: `NX-INV-${year}-${padded}`,
    }
  }
  return {
    orderNumber: `NX-${year}-${padded}${suffix}`,
    invoiceNumber: `NX-INV-${year}-${padded}${suffix}`,
  }
}

function buildCheckoutFromPaymentRecord(
  order: Record<string, unknown>,
  payment: Record<string, unknown> | null,
) {
  if (!payment) return null
  const meta =
    payment.metadata && typeof payment.metadata === 'object'
      ? (payment.metadata as Record<string, unknown>)
      : {}
  return buildClientCheckoutConfig({
    provider: (payment.provider as ActivePaymentProvider) ?? 'demo_gateway',
    providerPaymentIntentId: String(payment.providerPaymentIntentId ?? ''),
    gatewayOrderId:
      typeof payment.gatewayOrderId === 'string' && payment.gatewayOrderId
        ? payment.gatewayOrderId
        : typeof meta.gatewayOrderId === 'string'
          ? meta.gatewayOrderId
          : null,
    amountInr: Number(payment.amount ?? order.grandTotal ?? 0),
    orderNumber: String(order.orderNumber),
  })
}

export function sanitizeClientPayment(payment: Record<string, unknown> | null) {
  if (!payment) return null
  return {
    id: String(payment.id ?? ''),
    provider: String(payment.provider ?? ''),
    method: String(payment.method ?? ''),
    status: String(payment.status ?? ''),
    amount: Number(payment.amount ?? 0),
    currency: String(payment.currency ?? 'INR'),
    gatewayOrderId:
      typeof payment.gatewayOrderId === 'string' ? payment.gatewayOrderId : null,
    providerPaymentIntentId:
      payment.provider === 'demo_gateway'
        ? String(payment.providerPaymentIntentId ?? '')
        : null,
  }
}

export async function createCheckoutOrder(params: {
  cartDoc: Record<string, unknown>
  userId: string | null
  idempotencyKey: string
  email: string
  phone: string
  buyerGstin?: string
  shippingAddress: {
    fullName: string
    phone: string
    line1: string
    line2?: string
    landmark?: string
    city: string
    state: string
    pincode: string
    country?: string
  }
  billingAddress: {
    fullName: string
    phone: string
    line1: string
    line2?: string
    landmark?: string
    city: string
    state: string
    pincode: string
    country?: string
  }
  shippingMethod: 'standard' | 'express'
  paymentMethod: 'upi' | 'card' | 'netbanking' | 'cod'
  couponCode?: string | null
  applyStoreCredit?: boolean
  giftCardCode?: string | null
  codOtpCode?: string
  codOtpToken?: string
  preferredProvider?: 'demo_gateway' | 'razorpay'
  attribution?: {
    utmSource?: string
    utmMedium?: string
    utmCampaign?: string
    utmTerm?: string
    utmContent?: string
    referrer?: string
    landingPath?: string
  }
}) {
  const payload = await getPayloadClient()

  // 1 & 2. Parallel idempotency check, cached settings, cart hydration & order number generation
  const [existingByKey, settings, hydratedInitialCart, initialIds] = await Promise.all([
    payload.find({
      collection: 'orders',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { idempotencyKey: { equals: params.idempotencyKey } },
    }),
    getCachedStoreSettings(),
    hydrateCart(params.cartDoc, {
      shippingState: params.shippingAddress.state,
      pincode: params.shippingAddress.pincode,
      shippingMethod: params.shippingMethod,
      paymentMethod: params.paymentMethod,
      overrideCouponCode: params.couponCode !== undefined ? params.couponCode : undefined,
    }),
    generateNextOrderIdentifiers(),
  ])

  if (existingByKey.docs[0]) {
    const existingOrder = existingByKey.docs[0] as unknown as Record<string, unknown>
    const paymentRes = await payload.find({
      collection: 'payments',
      overrideAccess: true,
      depth: 0,
      sort: '-createdAt',
      limit: 1,
      where: { order: { equals: String(existingOrder.id) } },
    })
    const existingPayment = (paymentRes.docs[0] as unknown as Record<string, unknown>) ?? null
    return {
      ok: true as const,
      replayed: true,
      order: existingOrder,
      payment: existingPayment,
      checkout: buildCheckoutFromPaymentRecord(existingOrder, existingPayment),
    }
  }

  if (!params.userId && !settings.allowGuestCheckout) {
    return {
      ok: false as const,
      status: 401,
      code: 'AUTH_REQUIRED',
      message: 'Please sign in to complete checkout.',
    }
  }

  const serviceability = checkPincodeServiceability(params.shippingAddress.pincode, settings)
  if (!serviceability.serviceable) {
    return {
      ok: false as const,
      status: 422,
      code: 'UNSERVICEABLE_PINCODE',
      message: serviceability.message,
    }
  }

  const cart = hydratedInitialCart

  if (cart.items.length === 0) {
    return {
      ok: false as const,
      status: 400,
      code: 'EMPTY_CART',
      message: 'Your shopping bag is empty.',
    }
  }

  if (params.couponCode && cart.quote.couponError) {
    return {
      ok: false as const,
      status: 422,
      code: 'INVALID_COUPON',
      message: cart.quote.couponError,
    }
  }

  if (params.paymentMethod === 'cod' && !cart.quote.codEligibility.eligible) {
    return {
      ok: false as const,
      status: 422,
      code: 'COD_INELIGIBLE',
      message:
        cart.quote.codEligibility.reason || 'Cash on Delivery is unavailable for this order.',
    }
  }

  let codOtpVerified = false
  if (params.paymentMethod === 'cod') {
    if (params.codOtpCode && params.codOtpToken) {
      const otpCheck = verifyCodOtpChallenge({
        phone: params.phone,
        code: params.codOtpCode,
        token: params.codOtpToken,
      })
      if (!otpCheck.valid) {
        return {
          ok: false as const,
          status: 422,
          code: 'INVALID_COD_OTP',
          message: otpCheck.reason || 'Invalid COD verification OTP.',
        }
      }
      codOtpVerified = true
    } else if (process.env.REQUIRE_COD_OTP === 'true') {
      return {
        ok: false as const,
        status: 422,
        code: 'COD_OTP_REQUIRED',
        message: 'Please verify your mobile number via 6-digit OTP to place a Cash on Delivery order.',
      }
    }

    if (params.userId) {
      const userDoc = (await payload.findByID({
        collection: 'users',
        id: params.userId,
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
      if (Number(userDoc.rtoCount ?? 0) >= 3) {
        return {
          ok: false as const,
          status: 422,
          code: 'COD_RESTRICTED_RTO',
          message: 'Cash on Delivery is restricted after repeated undelivered shipments. Please use UPI or Card.',
        }
      }
    }
  }

  let remainingPayable = cart.quote.grandTotal
  let giftCardApplied = 0
  let appliedGiftCardDoc: Record<string, unknown> | null = null
  const cleanGiftCode = params.giftCardCode?.trim().toUpperCase()
  if (cleanGiftCode) {
    const gcRes = await payload.find({
      collection: 'gift-cards',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { code: { equals: cleanGiftCode } },
    })
    const gcDoc = gcRes.docs[0] as unknown as Record<string, unknown> | undefined
    if (!gcDoc || gcDoc.isActive === false) {
      return { ok: false as const, status: 422, code: 'INVALID_GIFT_CARD', message: 'Gift card is invalid or inactive.' }
    }
    if (gcDoc.expiresAt && new Date(String(gcDoc.expiresAt)).getTime() < Date.now()) {
      return { ok: false as const, status: 422, code: 'EXPIRED_GIFT_CARD', message: 'Gift card has expired.' }
    }
    const bal = Math.max(0, Number(gcDoc.currentBalance ?? 0))
    if (bal <= 0) {
      return { ok: false as const, status: 422, code: 'EMPTY_GIFT_CARD', message: 'Gift card has zero remaining balance.' }
    }
    giftCardApplied = Math.min(remainingPayable, bal)
    remainingPayable = Math.max(0, remainingPayable - giftCardApplied)
    appliedGiftCardDoc = gcDoc
  }

  let storeCreditApplied = 0
  let creditUserDoc: Record<string, unknown> | null = null
  if (params.applyStoreCredit && params.userId && remainingPayable > 0) {
    const uDoc = (await payload.findByID({
      collection: 'users',
      id: params.userId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>
    const userBal = Math.max(0, Number(uDoc.storeCreditBalance ?? 0))
    if (userBal > 0) {
      storeCreditApplied = Math.min(remainingPayable, userBal)
      remainingPayable = Math.max(0, remainingPayable - storeCreditApplied)
      creditUserDoc = uDoc
    }
  }

  const isCod = params.paymentMethod === 'cod'
  const isPaidByCredits = !isCod && remainingPayable === 0

  // 3. Reserve stock optimistically with TTL before writing order & creating Razorpay order
  const { orderNumber, invoiceNumber } = initialIds
  const reserveResult = await reserveStockForOrder({
    orderNumber,
    cartId: cart.id,
    ttlMinutes: settings.reservationTtlMinutes,
    skipExpiredCleanup: true,
    items: cart.items.map((i) => ({
      variantId: i.variantId,
      productId: i.productId,
      quantity: i.quantity,
      sku: i.sku,
    })),
  })

  if (!reserveResult.ok) {
    return { ok: false as const, status: 409, code: 'OUT_OF_STOCK', message: reserveResult.message }
  }

  const sqlClient = getRawSqlClient(payload)
  const deductNowIso = new Date().toISOString()

  if (appliedGiftCardDoc && giftCardApplied > 0) {
    if (sqlClient) {
      const gcRes = await sqlClient.execute({
        sql: `UPDATE gift_cards SET current_balance = current_balance - ?, updated_at = ? WHERE id = ? AND current_balance >= ? AND is_active = TRUE`,
        args: [giftCardApplied, deductNowIso, String(appliedGiftCardDoc.id), giftCardApplied],
      })
      if ((gcRes.rowsAffected ?? 0) !== 1) {
        await releaseReservationIds(reserveResult.reservationIds)
        return {
          ok: false as const,
          status: 409,
          code: 'GIFT_CARD_INSUFFICIENT',
          message: 'Gift card balance changed. Please re-apply your gift card.',
        }
      }
    } else {
      await payload.update({
        collection: 'gift-cards',
        id: String(appliedGiftCardDoc.id),
        overrideAccess: true,
        data: {
          currentBalance: Math.max(0, Number(appliedGiftCardDoc.currentBalance ?? 0) - giftCardApplied),
        },
      })
    }
  }

  if (creditUserDoc && storeCreditApplied > 0) {
    if (sqlClient) {
      const creditRes = await sqlClient.execute({
        sql: `UPDATE users SET store_credit_balance = store_credit_balance - ?, updated_at = ? WHERE id = ? AND store_credit_balance >= ?`,
        args: [storeCreditApplied, deductNowIso, String(creditUserDoc.id), storeCreditApplied],
      })
      if ((creditRes.rowsAffected ?? 0) !== 1) {
        if (appliedGiftCardDoc && giftCardApplied > 0) {
          await sqlClient.execute({
            sql: `UPDATE gift_cards SET current_balance = COALESCE(current_balance, 0) + ?, updated_at = ? WHERE id = ?`,
            args: [giftCardApplied, new Date().toISOString(), String(appliedGiftCardDoc.id)],
          })
        }
        await releaseReservationIds(reserveResult.reservationIds)
        return {
          ok: false as const,
          status: 409,
          code: 'STORE_CREDIT_INSUFFICIENT',
          message: 'Store credit balance changed. Please retry checkout.',
        }
      }
    } else {
      await payload.update({
        collection: 'users',
        id: String(creditUserDoc.id),
        overrideAccess: true,
        data: {
          storeCreditBalance: Math.max(0, Number(creditUserDoc.storeCreditBalance ?? 0) - storeCreditApplied),
        },
      })
    }
  }

  // 4. Create immutable order snapshot
  const order = (await payload.create({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    data: {
      orderNumber,
      invoiceNumber,
      idempotencyKey: params.idempotencyKey,
      ...(params.userId ? { user: params.userId } : {}),
      email: params.email,
      phone: params.phone,
      buyerGstin: params.buyerGstin || undefined,
      codOtpVerified,
      storeCreditApplied,
      giftCardCode: cleanGiftCode || undefined,
      giftCardApplied,
      ...(params.attribution ? { attribution: params.attribution } : {}),
      status: isCod || isPaidByCredits ? 'confirmed' : 'pending_payment',
      paymentStatus: isCod ? 'cod_pending' : isPaidByCredits ? 'paid' : 'pending',
      fulfillmentStatus: 'unfulfilled',
      paymentMethod: params.paymentMethod,
      shippingMethod: params.shippingMethod,
      currency: 'INR',
      subtotal: cart.quote.subtotal,
      discountTotal: cart.quote.discountTotal,
      couponCode: cart.quote.couponCode || undefined,
      gstType: cart.quote.gstType,
      taxableAmount: cart.quote.taxableAmount,
      cgstTotal: cart.quote.cgstTotal,
      sgstTotal: cart.quote.sgstTotal,
      igstTotal: cart.quote.igstTotal,
      taxTotal: cart.quote.taxTotal,
      shippingTotal: cart.quote.shippingTotal,
      codFee: cart.quote.codFee,
      grandTotal: remainingPayable,
      shippingAddress: {
        ...params.shippingAddress,
        country: params.shippingAddress.country || 'India',
      },
      billingAddress: {
        ...params.billingAddress,
        country: params.billingAddress.country || 'India',
      },
      items: cart.quote.items.map((line) => ({
        product: line.productId,
        variant: line.variantId,
        titleSnapshot: line.title,
        variantTitleSnapshot: line.variantTitle,
        sku: line.sku,
        hsnCode: line.hsnCode,
        gstRate: line.gstRate,
        quantity: line.quantity,
        unitPriceSnapshot: line.unitPrice,
        discountAmount: line.discountAmount,
        cgstAmount: line.cgstAmount,
        sgstAmount: line.sgstAmount,
        igstAmount: line.igstAmount,
        taxAmount: line.taxAmount,
        lineTotal: line.netLineTotal,
        imageUrlSnapshot: line.imageUrl ?? undefined,
      })),
      ...(isCod
        ? {
            shipment: {
              carrier: params.shippingMethod === 'express' ? 'BlueDart' : 'Delhivery',
              estimatedDelivery:
                params.shippingMethod === 'express'
                  ? settings.expressEtaDays
                  : settings.standardEtaDays,
            },
          }
        : {}),
      placedAt: new Date().toISOString(),
    },
  })) as unknown as Record<string, unknown>

  // 5. Link reservations & initialize payment intent in parallel
  let gateway: Awaited<ReturnType<typeof initializeGatewayPayment>>
  if (isPaidByCredits) {
    await linkReservationsToOrder(reserveResult.reservationIds, String(order.id))
    gateway = {
      provider: 'demo_gateway',
      providerPaymentIntentId: `credit_${orderNumber.toLowerCase()}`,
      mode: 'demo_adapter',
    }
  } else {
    try {
      const [, initGateway] = await Promise.all([
        linkReservationsToOrder(reserveResult.reservationIds, String(order.id)),
        initializeGatewayPayment({
          orderId: String(order.id),
          orderNumber,
          amountInr: remainingPayable,
          method: params.paymentMethod,
          email: params.email,
          idempotencyKey: params.idempotencyKey,
          receipt: orderNumber,
          preferredProvider: params.preferredProvider,
        }),
      ])
      gateway = initGateway
    } catch (err) {
      await Promise.all([
        releaseReservationIds(reserveResult.reservationIds),
        restoreOrderCredits(String(order.id), 'Gateway initialization failed'),
        payload.update({
          collection: 'orders',
          id: String(order.id),
          overrideAccess: true,
          depth: 0,
          data: {
            status: 'cancelled',
            paymentStatus: 'failed',
          },
        }),
      ])
      return {
        ok: false as const,
        status: 502,
        code: 'PAYMENT_GATEWAY_ERROR',
        message: err instanceof Error ? err.message : 'Unable to initialize payment gateway.',
      }
    }
  }

  const payment = (await payload.create({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    data: {
      order: String(order.id),
      cart: cart.id,
      provider: gateway.provider,
      method: params.paymentMethod,
      providerPaymentIntentId: gateway.providerPaymentIntentId,
      idempotencyKey: params.idempotencyKey,
      gatewayOrderId: gateway.gatewayOrderId ?? undefined,
      amount: remainingPayable,
      refundedAmount: 0,
      currency: 'INR',
      status: isPaidByCredits ? 'succeeded' : isCod ? 'pending' : 'created',
      metadata: {
        mode: gateway.mode,
        gatewayOrderId: gateway.gatewayOrderId ?? null,
        cartId: cart.id,
      },
    },
  })) as unknown as Record<string, unknown>

  // 6. For COD or 100%-credit orders: commit stock immediately, increment coupon usage, and clear active cart
  if (isCod || isPaidByCredits) {
    const couponPromise = cart.quote.couponCode
      ? payload
          .find({
            collection: 'coupons',
            overrideAccess: true,
            depth: 0,
            limit: 1,
            where: { code: { equals: cart.quote.couponCode } },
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

    await Promise.all([
      commitOrderReservations(String(order.id), orderNumber),
      couponPromise,
      payload.update({
        collection: 'carts',
        id: cart.id,
        overrideAccess: true,
        depth: 0,
        data: {
          items: [],
          couponCode: null,
          status: 'converted',
        },
      }),
    ])

    await runInBackground(async () => {
      const storeCtx = await buildEmailStoreContext()
      const renderedCod = renderOrderConfirmationEmail(
        order as unknown as EmailOrderSnapshot,
        storeCtx,
        { isCod },
      )
      await sendTransactionalEmail({
        to: params.email,
        subject: renderedCod.subject,
        html: renderedCod.html,
        text: renderedCod.text,
        idempotencyKey: `order-confirmed:${orderNumber}`,
        eventType: 'order_confirmed',
        orderNumber,
      })
      void sendWhatsAppMessage({
        to: params.phone,
        templateKey: 'order_confirmed',
        orderNumber,
        dedupeKey: `wa-confirmed:${orderNumber}`,
        text: `NexaStore: ${isCod ? 'COD ' : ''}Order ${orderNumber} (${formatINR(remainingPayable)}) confirmed!`,
      })
      void sendMetaCapiPurchase({
        orderNumber,
        email: params.email,
        phone: params.phone,
        grandTotal: remainingPayable,
      })
    })
  }

  const checkout = buildClientCheckoutConfig({
    provider: gateway.provider,
    providerPaymentIntentId: gateway.providerPaymentIntentId,
    gatewayOrderId: gateway.gatewayOrderId ?? null,
    clientSecret: gateway.clientSecret ?? null,
    amountInr: remainingPayable,
    orderNumber,
  })

  return {
    ok: true as const,
    replayed: false,
    order,
    payment,
    gateway,
    checkout,
  }
}

export async function retryCheckoutPayment(params: {
  orderId: string
  idempotencyKey: string
  preferredProvider?: 'demo_gateway' | 'razorpay'
}) {
  const payload = await getPayloadClient()

  // 1. Idempotent retry check on payment record
  const existingPayRes = await payload.find({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { idempotencyKey: { equals: params.idempotencyKey } },
  })
  if (existingPayRes.docs[0]) {
    const existingPayment = existingPayRes.docs[0] as unknown as Record<string, unknown>
    const existingOrder = (await payload.findByID({
      collection: 'orders',
      id: String(extractRelationId(existingPayment.order) ?? params.orderId),
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>
    return {
      ok: true as const,
      replayed: true,
      order: existingOrder,
      payment: existingPayment,
      checkout: buildCheckoutFromPaymentRecord(existingOrder, existingPayment),
    }
  }

  const order = (await payload.findByID({
    collection: 'orders',
    id: params.orderId,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  if (order.paymentMethod === 'cod') {
    return {
      ok: false as const,
      status: 409,
      code: 'INVALID_STATE',
      message: 'Cash on Delivery orders do not support online payment retry.',
    }
  }
  if (order.paymentStatus === 'paid') {
    return {
      ok: false as const,
      status: 409,
      code: 'ALREADY_PAID',
      message: 'This order is already paid.',
    }
  }
  if (order.status !== 'pending_payment' && order.status !== 'payment_failed') {
    return {
      ok: false as const,
      status: 409,
      code: 'INVALID_STATE',
      message: `Cannot retry payment for order in "${String(order.status)}" status.`,
    }
  }

  await releaseExpiredReservations()
  const orderNumber = String(order.orderNumber)
  const settings = await getCachedStoreSettings()

  const activeRes = await payload.find({
    collection: 'stock-reservations',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: {
      and: [{ order: { equals: String(order.id) } }, { status: { equals: 'active' } }],
    },
  })

  let createdNewReservations = false
  if (activeRes.docs.length === 0) {
    const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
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
      return { ok: false as const, status: 409, code: 'OUT_OF_STOCK', message: reReserved.message }
    }
    await linkReservationsToOrder(reReserved.reservationIds, String(order.id))
    createdNewReservations = true
  }

  const priorPayments = await payload.find({
    collection: 'payments',
    overrideAccess: true,
    depth: 0,
    sort: '-createdAt',
    limit: 10,
    where: { order: { equals: String(order.id) } },
  })
  const firstMeta =
    priorPayments.docs[0] && typeof (priorPayments.docs[0] as unknown as Record<string, unknown>).metadata === 'object'
      ? ((priorPayments.docs[0] as unknown as Record<string, unknown>).metadata as Record<string, unknown>)
      : {}
  const cartIdFromRel = priorPayments.docs[0]
    ? extractRelationId((priorPayments.docs[0] as unknown as Record<string, unknown>).cart)
    : null
  const cartId =
    (cartIdFromRel ? String(cartIdFromRel) : null) ??
    (typeof firstMeta.cartId === 'string' ? firstMeta.cartId : null)
  const attempt = priorPayments.totalDocs + 1

  const rawMethod = String(order.paymentMethod ?? 'upi')
  const method: 'upi' | 'card' | 'netbanking' =
    rawMethod === 'card' || rawMethod === 'netbanking' ? rawMethod : 'upi'

  let gateway: Awaited<ReturnType<typeof initializeGatewayPayment>>
  try {
    gateway = await initializeGatewayPayment({
      orderId: String(order.id),
      orderNumber,
      amountInr: Number(order.grandTotal ?? 0),
      method,
      email: String(order.email ?? ''),
      idempotencyKey: params.idempotencyKey,
      receipt: `${orderNumber}-R${attempt}`,
      preferredProvider: params.preferredProvider,
    })
  } catch (err) {
    if (createdNewReservations || activeRes.docs.length > 0) {
      await releaseOrderReservations(
        String(order.id),
        orderNumber,
        'Retry payment gateway initialization failed; stock reservation released.',
      )
    }
    return {
      ok: false as const,
      status: 502,
      code: 'PAYMENT_GATEWAY_ERROR',
      message: err instanceof Error ? err.message : 'Unable to initialize retry payment.',
    }
  }

  const payment = (await payload.create({
    collection: 'payments',
    overrideAccess: true,
    data: {
      order: String(order.id),
      ...(cartId ? { cart: cartId } : {}),
      provider: gateway.provider,
      method,
      providerPaymentIntentId: gateway.providerPaymentIntentId,
      idempotencyKey: params.idempotencyKey,
      gatewayOrderId: gateway.gatewayOrderId ?? undefined,
      amount: Number(order.grandTotal ?? 0),
      refundedAmount: 0,
      currency: 'INR',
      status: 'created',
      metadata: {
        mode: gateway.mode,
        gatewayOrderId: gateway.gatewayOrderId ?? null,
        cartId,
        retryAttempt: attempt,
      },
    },
  })) as unknown as Record<string, unknown>

  const updatedOrder = (await payload.update({
    collection: 'orders',
    id: String(order.id),
    overrideAccess: true,
    data: {
      status: 'pending_payment',
      paymentStatus: 'pending',
    },
  })) as unknown as Record<string, unknown>

  const checkout = buildClientCheckoutConfig({
    provider: gateway.provider,
    providerPaymentIntentId: gateway.providerPaymentIntentId,
    gatewayOrderId: gateway.gatewayOrderId ?? null,
    clientSecret: gateway.clientSecret ?? null,
    amountInr: Number(order.grandTotal ?? 0),
    orderNumber,
  })

  return {
    ok: true as const,
    replayed: false,
    order: updatedOrder,
    payment,
    checkout,
  }
}
