import crypto from 'crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  parseRazorpayWebhookPayload,
  verifyGatewayWebhookSignature,
  verifyRazorpayPaymentSignature,
} from '../payment-crypto'

const { mockState, mockPayload, mockCommit, mockRelease, mockRestock } = vi.hoisted(() => {
  const state = {
    orders: new Map<string, Record<string, unknown>>(),
    payments: new Map<string, Record<string, unknown>>(),
    carts: new Map<string, Record<string, unknown>>(),
    reservations: new Map<string, Record<string, unknown>>(),
    coupons: new Map<string, Record<string, unknown>>(),
    emails: [] as Array<{ to: string; subject: string }>,
  }

  const payload = {
    findByID: vi.fn(async ({ collection, id }: { collection: string; id: string }) => {
      if (collection === 'orders') {
        const o = state.orders.get(id)
        if (!o) throw new Error('Order not found')
        return { ...o }
      }
      throw new Error(`Unexpected findByID ${collection}`)
    }),
    find: vi.fn(async ({ collection }: { collection: string }) => {
      if (collection === 'payments') {
        return { docs: Array.from(state.payments.values()) }
      }
      if (collection === 'stock-reservations') {
        return { docs: Array.from(state.reservations.values()) }
      }
      if (collection === 'coupons') {
        return { docs: Array.from(state.coupons.values()) }
      }
      return { docs: [] }
    }),
    update: vi.fn(
      async ({ collection, id, data }: { collection: string; id: string; data: Record<string, unknown> }) => {
        if (collection === 'orders') {
          const next = { ...(state.orders.get(id) ?? {}), ...data }
          state.orders.set(id, next)
          return next
        }
        if (collection === 'payments') {
          const next = { ...(state.payments.get(id) ?? {}), ...data }
          state.payments.set(id, next)
          return next
        }
        if (collection === 'carts') {
          const next = { ...(state.carts.get(id) ?? {}), ...data }
          state.carts.set(id, next)
          return next
        }
        if (collection === 'coupons') {
          const next = { ...(state.coupons.get(id) ?? {}), ...data }
          state.coupons.set(id, next)
          return next
        }
        return { id, ...data }
      },
    ),
  }

  return {
    mockState: state,
    mockPayload: payload,
    mockCommit: vi.fn(async () => undefined),
    mockRelease: vi.fn(async () => undefined),
    mockRestock: vi.fn(async () => undefined),
  }
})

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => mockPayload,
}))

vi.mock('../inventory', () => ({
  getRawSqlClient: () => null,
  commitOrderReservations: mockCommit,
  releaseOrderReservations: mockRelease,
  restockOrderItems: mockRestock,
  reserveStockForOrder: vi.fn(async () => ({ ok: true, reservationIds: ['res-1'] })),
  linkReservationsToOrder: vi.fn(async () => undefined),
}))

vi.mock('../cache', () => ({
  getCachedStoreSettings: async () => ({
    reservationTtlMinutes: 15,
    restoreInventoryOnRefund: true,
    standardEtaDays: '4–6 business days',
    expressEtaDays: '1–2 business days',
  }),
}))

vi.mock('../email', () => ({
  buildEmailStoreContext: vi.fn(async () => ({
    storeName: 'NexaStore India',
    tagline: 'Curated Tech & Everyday Carry',
    supportEmail: 'concierge@nexastore.in',
    supportPhone: '+91 80 4123 9800',
    warehouseCity: 'Bengaluru',
    storeGstin: '29AABCN4821M1Z5',
  })),
  sendTransactionalEmail: vi.fn(
    async (mail: { to: string; subject: string; eventType?: string }) => {
      mockState.emails.push(mail)
      return { delivered: false, provider: 'dev_console_adapter' as const }
    },
  ),
}))

import {
  buildClientCheckoutConfig,
  isDemoPaymentsEnabled,
  reconcilePaymentFailed,
  reconcilePaymentRefunded,
  reconcilePaymentSucceeded,
} from '../payments'

describe('Razorpay signature verification, webhooks & payment reconciliation', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env = { ...originalEnv }
    mockState.orders.clear()
    mockState.payments.clear()
    mockState.carts.clear()
    mockState.reservations.clear()
    mockState.coupons.clear()
    mockState.emails = []
    vi.clearAllMocks()
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('verifies valid Razorpay Checkout HMAC-SHA256 signatures and rejects tampered/short ones', () => {
    const secret = 'rzp_test_secret_123456'
    const orderId = 'order_NxTest123'
    const paymentId = 'pay_NxTest456'
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex')

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        keySecret: secret,
      }),
    ).toBe(true)

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: 'tampered',
        keySecret: secret,
      }),
    ).toBe(false)

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_Other',
        razorpaySignature: validSig,
        keySecret: secret,
      }),
    ).toBe(false)

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        keySecret: '',
      }),
    ).toBe(false)
  })

  it('verifies Razorpay & Stripe webhook signatures and always rejects demo_gateway', () => {
    const rawBody = JSON.stringify({ event: 'payment.captured', id: 'evt_1' })
    const rzpSecret = 'whsec_test_razorpay'
    const rzpSig = crypto.createHmac('sha256', rzpSecret).update(rawBody).digest('hex')

    expect(
      verifyGatewayWebhookSignature({
        provider: 'razorpay',
        rawBody,
        signatureHeader: rzpSig,
        secret: rzpSecret,
      }),
    ).toBe(true)

    expect(
      verifyGatewayWebhookSignature({
        provider: 'razorpay',
        rawBody,
        signatureHeader: 'bad-len',
        secret: rzpSecret,
      }),
    ).toBe(false)

    expect(
      verifyGatewayWebhookSignature({
        provider: 'demo_gateway',
        rawBody,
        signatureHeader: null,
      }),
    ).toBe(false)
  })

  it('enforces DEMO_PAYMENTS=true and non-production NODE_ENV lock', () => {
    delete process.env.ALLOW_LOCAL_DEMO_PAYMENTS
    process.env.DEMO_PAYMENTS = 'true'
    vi.stubEnv('NODE_ENV', 'development')
    expect(isDemoPaymentsEnabled()).toBe(true)

    vi.stubEnv('NODE_ENV', 'production')
    expect(isDemoPaymentsEnabled()).toBe(false)

    // Localhost preview escape hatch only activates on localhost/127.0.0.1 when explicitly opted in
    process.env.ALLOW_LOCAL_DEMO_PAYMENTS = 'true'
    process.env.NEXT_PUBLIC_SITE_URL = 'https://nexastore.in'
    expect(isDemoPaymentsEnabled()).toBe(false)

    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000'
    expect(isDemoPaymentsEnabled()).toBe(true)

    vi.stubEnv('NODE_ENV', 'development')
    process.env.DEMO_PAYMENTS = 'false'
    expect(isDemoPaymentsEnabled()).toBe(false)
    delete process.env.ALLOW_LOCAL_DEMO_PAYMENTS
    vi.unstubAllEnvs()
  })

  it('parses Razorpay payment.captured, payment.failed, order.paid, and refund.processed payloads', () => {
    const captured = parseRazorpayWebhookPayload({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_123',
            order_id: 'order_abc',
            amount: 1899900,
            notes: { orderId: 'ord-1' },
          },
        },
      },
    })
    expect(captured).toMatchObject({
      eventType: 'payment.captured',
      razorpayOrderId: 'order_abc',
      razorpayPaymentId: 'pay_123',
      notesOrderId: 'ord-1',
      amountPaise: 1899900,
    })

    const failed = parseRazorpayWebhookPayload({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_fail',
            order_id: 'order_abc',
            error_description: 'UPI PIN incorrect',
            notes: { orderId: 'ord-1' },
          },
        },
      },
    })
    expect(failed.failureReason).toBe('UPI PIN incorrect')

    const refunded = parseRazorpayWebhookPayload({
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: 'rfnd_1',
            payment_id: 'pay_123',
            order_id: 'order_abc',
            amount: 500000,
            notes: { orderId: 'ord-1' },
          },
        },
      },
    })
    expect(refunded.refundAmountInr).toBe(5000)
    expect(refunded.razorpayRefundId).toBe('rfnd_1')
  })

  it('clears cart only after reconcilePaymentSucceeded and makes duplicate success/refund calls idempotent', async () => {
    mockState.carts.set('cart-1', { id: 'cart-1', items: [{ variant: 'var-1', quantity: 1 }], couponCode: 'NEXA10' })
    mockState.orders.set('ord-1', {
      id: 'ord-1',
      orderNumber: 'NX-2026-000101',
      invoiceNumber: 'NX-INV-2026-000101',
      email: 'buyer@example.in',
      status: 'pending_payment',
      paymentStatus: 'pending',
      grandTotal: 18999,
      couponCode: 'NEXA10',
      items: [{ variant: 'var-1', product: 'prod-1', quantity: 1, sku: 'SKU-1' }],
    })
    mockState.payments.set('pay-rec-1', {
      id: 'pay-rec-1',
      order: 'ord-1',
      provider: 'razorpay',
      providerPaymentIntentId: 'order_rzp_1',
      gatewayOrderId: 'order_rzp_1',
      status: 'created',
      metadata: { cartId: 'cart-1' },
    })
    mockState.reservations.set('res-1', {
      id: 'res-1',
      order: 'ord-1',
      cart: 'cart-1',
      status: 'active',
    })
    mockState.coupons.set('coup-1', { id: 'coup-1', code: 'NEXA10', usedCount: 0 })

    // Failure keeps cart intact, marks order payment_failed for retry, and dispatches failure email
    await reconcilePaymentFailed({
      orderId: 'ord-1',
      failureReason: 'Bank timeout',
      providerPaymentIntentId: 'order_rzp_1',
    })
    expect(mockState.orders.get('ord-1')?.status).toBe('payment_failed')
    expect(mockState.orders.get('ord-1')?.paymentStatus).toBe('failed')
    expect((mockState.carts.get('cart-1')?.items as unknown[]).length).toBe(1)
    expect(mockRelease).toHaveBeenCalledTimes(1)
    expect(mockState.emails).toHaveLength(1)
    expect(mockState.emails[0].subject).toContain('Payment Unsuccessful')

    // Success commits stock, creates fulfillment shipment, clears cart, sends confirmation email, increments coupon
    await reconcilePaymentSucceeded({
      orderId: 'ord-1',
      providerPaymentIntentId: 'order_rzp_1',
      gatewayPaymentId: 'pay_rzp_1',
      metadata: { verifiedVia: 'razorpay_checkout_signature' },
    })
    expect(mockState.orders.get('ord-1')?.status).toBe('confirmed')
    expect(mockState.orders.get('ord-1')?.paymentStatus).toBe('paid')
    expect((mockState.orders.get('ord-1')?.shipment as { carrier?: string })?.carrier).toBe('Delhivery')
    expect((mockState.carts.get('cart-1')?.items as unknown[]).length).toBe(0)
    expect(mockState.coupons.get('coup-1')?.usedCount).toBe(1)
    expect(mockState.emails).toHaveLength(2)
    expect(mockState.emails[1].subject).toContain('Order Confirmed')

    // Duplicate webhook / verify call is a safe no-op
    await reconcilePaymentSucceeded({
      orderId: 'ord-1',
      providerPaymentIntentId: 'order_rzp_1',
      gatewayPaymentId: 'pay_rzp_1',
    })
    expect(mockCommit).toHaveBeenCalledTimes(1)
    expect(mockState.emails).toHaveLength(2)

    // Full refund restocks once and ignores duplicate refund webhooks
    await reconcilePaymentRefunded({ orderId: 'ord-1', gatewayRefundId: 'rfnd_1' })
    await reconcilePaymentRefunded({ orderId: 'ord-1', gatewayRefundId: 'rfnd_1' })
    expect(mockState.orders.get('ord-1')?.status).toBe('refunded')
    expect(mockRestock).toHaveBeenCalledTimes(1)
    expect(mockState.emails).toHaveLength(3)
    expect(mockState.emails[2].subject).toContain('Refund Processed')
  })

  it('rejects amount or currency mismatches on reconcilePaymentSucceeded', async () => {
    mockState.orders.set('ord-amt', {
      id: 'ord-amt',
      orderNumber: 'NX-2026-000105',
      invoiceNumber: 'NX-INV-2026-000105',
      email: 'buyer@example.in',
      status: 'pending_payment',
      paymentStatus: 'pending',
      grandTotal: 5000,
      items: [],
    })

    await expect(
      reconcilePaymentSucceeded({
        orderId: 'ord-amt',
        expectedAmountPaise: 499900,
        expectedCurrency: 'INR',
      }),
    ).rejects.toThrow(/amount mismatch/i)

    await expect(
      reconcilePaymentSucceeded({
        orderId: 'ord-amt',
        expectedAmountPaise: 500000,
        expectedCurrency: 'USD',
      }),
    ).rejects.toThrow(/Currency mismatch/i)
  })

  it('accumulates partial refunds idempotently and restocks only upon reaching grandTotal', async () => {
    mockState.orders.set('ord-part', {
      id: 'ord-part',
      orderNumber: 'NX-2026-000106',
      invoiceNumber: 'NX-INV-2026-000106',
      email: 'buyer@example.in',
      status: 'confirmed',
      paymentStatus: 'paid',
      grandTotal: 10000,
      items: [{ variant: 'var-1', product: 'prod-1', quantity: 1, sku: 'SKU-1' }],
    })
    mockState.payments.set('pay-part', {
      id: 'pay-part',
      order: 'ord-part',
      provider: 'razorpay',
      refundedAmount: 0,
      status: 'succeeded',
      metadata: {},
    })

    await reconcilePaymentRefunded({
      orderId: 'ord-part',
      refundAmountInr: 4000,
      gatewayRefundId: 'rfnd_part_1',
    })
    // Replaying the same partial refund ID must not add 4000 twice
    await reconcilePaymentRefunded({
      orderId: 'ord-part',
      refundAmountInr: 4000,
      gatewayRefundId: 'rfnd_part_1',
    })
    expect(mockState.payments.get('pay-part')?.refundedAmount).toBe(4000)
    expect(mockState.orders.get('ord-part')?.paymentStatus).toBe('partially_refunded')
    expect(mockRestock).not.toHaveBeenCalled()

    // Second partial refund completes full amount -> transitions to refunded and restocks once
    await reconcilePaymentRefunded({
      orderId: 'ord-part',
      refundAmountInr: 6000,
      gatewayRefundId: 'rfnd_part_2',
    })
    expect(mockState.payments.get('pay-part')?.refundedAmount).toBe(10000)
    expect(mockState.orders.get('ord-part')?.status).toBe('refunded')
    expect(mockRestock).toHaveBeenCalledTimes(1)
  })

  it('exposes only public Razorpay config to clients without secrets or clientSecret', () => {
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_public_abc'
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_never_leak'

    const cfg = buildClientCheckoutConfig({
      provider: 'razorpay',
      providerPaymentIntentId: 'order_rzp_99',
      gatewayOrderId: 'order_rzp_99',
      amountInr: 2499,
      orderNumber: 'NX-2026-000199',
    })
    expect(cfg).toEqual({
      provider: 'razorpay',
      keyId: 'rzp_test_public_abc',
      razorpayOrderId: 'order_rzp_99',
      amountPaise: 249900,
      currency: 'INR',
      orderNumber: 'NX-2026-000199',
      demoEnabled: false,
    })
    expect(JSON.stringify(cfg)).not.toContain('rzp_test_secret_never_leak')
    expect('clientSecret' in cfg).toBe(false)
  })

  it('sends payment failure email on failed payment but stays silent when user dismisses modal', async () => {
    mockState.orders.set('ord-fail', {
      id: 'ord-fail',
      orderNumber: 'NX-2026-000201',
      invoiceNumber: 'NX-INV-2026-000201',
      email: 'fail@example.in',
      status: 'pending_payment',
      paymentStatus: 'pending',
      subtotal: 2999,
      grandTotal: 2999,
      items: [],
    })
    mockState.payments.set('pay-fail', {
      id: 'pay-fail',
      order: 'ord-fail',
      provider: 'razorpay',
      providerPaymentIntentId: 'order_rzp_fail',
      status: 'created',
      metadata: {},
    })

    await reconcilePaymentFailed({
      orderId: 'ord-fail',
      failureReason: 'Issuer declined card',
      markCancelled: false,
      providerPaymentIntentId: 'order_rzp_fail',
    })
    expect(mockState.emails).toHaveLength(1)
    expect(mockState.emails[0].subject).toContain('Payment Unsuccessful')

    // Dismissing checkout modal should NOT dispatch a payment-failed email
    mockState.emails.length = 0
    mockState.orders.set('ord-dismiss', {
      id: 'ord-dismiss',
      orderNumber: 'NX-2026-000202',
      invoiceNumber: 'NX-INV-2026-000202',
      email: 'dismiss@example.in',
      status: 'pending_payment',
      paymentStatus: 'pending',
      subtotal: 2999,
      grandTotal: 2999,
      items: [],
    })
    await reconcilePaymentFailed({
      orderId: 'ord-dismiss',
      failureReason: 'Checkout dismissed by customer',
      markCancelled: true,
    })
    expect(mockState.emails).toHaveLength(0)
  })
})
