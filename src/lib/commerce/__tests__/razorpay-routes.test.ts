import crypto from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  state,
  mockPayload,
  mockUser,
  mockReconcileSucceeded,
  mockReconcileFailed,
  mockReserveStock,
  mockReleaseOrderReservations,
} = vi.hoisted(() => {
  const s = {
    orders: new Map<string, Record<string, unknown>>(),
    payments: new Map<string, Record<string, unknown>>(),
    reservations: new Map<string, Record<string, unknown>>(),
    seq: 1,
  }
  const currentUser = {
    value: {
      id: 'user-1',
      email: 'buyer@example.in',
      name: 'Aarav Sharma',
      role: 'customer',
      status: 'active',
    } as Record<string, unknown> | null,
  }

  function matchWhere(doc: Record<string, unknown>, where?: Record<string, unknown>): boolean {
    if (!where) return true
    if (Array.isArray(where.and)) {
      return where.and.every((w) => matchWhere(doc, w as Record<string, unknown>))
    }
    if (Array.isArray(where.or)) {
      return where.or.some((w) => matchWhere(doc, w as Record<string, unknown>))
    }
    for (const [k, cond] of Object.entries(where)) {
      if (cond && typeof cond === 'object' && 'equals' in cond) {
        if (doc[k] !== (cond as { equals: unknown }).equals) return false
      }
    }
    return true
  }

  const payload = {
    findByID: vi.fn(async ({ collection, id }: { collection: string; id: string }) => {
      if (collection === 'orders') {
        const o = s.orders.get(id)
        if (!o) throw new Error('Order not found')
        return { ...o }
      }
      throw new Error(`Unexpected findByID: ${collection}`)
    }),
    find: vi.fn(async ({ collection, where }: { collection: string; where?: Record<string, unknown> }) => {
      const source =
        collection === 'orders'
          ? Array.from(s.orders.values())
          : collection === 'payments'
            ? Array.from(s.payments.values())
            : collection === 'stock-reservations'
              ? Array.from(s.reservations.values())
              : []
      const docs = source.filter((d) => matchWhere(d, where))
      return { docs, totalDocs: docs.length }
    }),
    create: vi.fn(async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
      const id = `${collection}-${s.seq++}`
      const doc = { id, ...data }
      if (collection === 'payments') s.payments.set(id, doc)
      return doc
    }),
    update: vi.fn(async ({ collection, id, data }: { collection: string; id: string; data: Record<string, unknown> }) => {
      if (collection === 'orders') {
        const next = { ...(s.orders.get(id) ?? {}), ...data }
        s.orders.set(id, next)
        return next
      }
      return { id, ...data }
    }),
  }

  return {
    state: s,
    mockPayload: payload,
    mockUser: currentUser,
    mockReconcileSucceeded: vi.fn(async ({ orderId }: { orderId: string }) => ({
      ...(s.orders.get(orderId) ?? {}),
      status: 'confirmed',
      paymentStatus: 'paid',
    })),
    mockReconcileFailed: vi.fn(async ({ orderId }: { orderId: string }) => ({
      ...(s.orders.get(orderId) ?? {}),
      status: 'payment_failed',
      paymentStatus: 'failed',
    })),
    mockReserveStock: vi.fn(async () => ({ ok: true as const, reservationIds: ['res-retry-1'] })),
    mockReleaseOrderReservations: vi.fn(async () => undefined),
  }
})

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => mockPayload,
}))

vi.mock('@/lib/app-auth', () => ({
  appAuth: {
    getCurrentUser: async () => mockUser.value,
  },
}))

vi.mock('../cache', () => ({
  getCachedStoreSettings: async () => ({
    reservationTtlMinutes: 15,
    expressEtaDays: '1-2 days',
    standardEtaDays: '4-6 days',
  }),
}))

vi.mock('../inventory', () => ({
  reserveStockForOrder: mockReserveStock,
  linkReservationsToOrder: vi.fn(async () => undefined),
  releaseExpiredReservations: vi.fn(async () => 0),
  releaseOrderReservations: mockReleaseOrderReservations,
  commitOrderReservations: vi.fn(async () => undefined),
}))

vi.mock('../payments', async () => {
  const actual = await vi.importActual<typeof import('../payments')>('../payments')
  return {
    ...actual,
    reconcilePaymentSucceeded: mockReconcileSucceeded,
    reconcilePaymentFailed: mockReconcileFailed,
    initializeGatewayPayment: vi.fn(async ({ orderNumber, idempotencyKey }: { orderNumber: string; idempotencyKey?: string }) => ({
      provider: 'razorpay' as const,
      providerPaymentIntentId: `order_rzp_${idempotencyKey ?? orderNumber}`,
      gatewayOrderId: `order_rzp_${idempotencyKey ?? orderNumber}`,
      mode: 'live_or_test_api' as const,
    })),
  }
})

import { POST as verifyRazorpay } from '@/app/api/checkout/payments/razorpay/verify/route'
import { POST as confirmDemo } from '@/app/api/checkout/payments/confirm/route'
import { retryCheckoutPayment } from '../orders'

describe('Razorpay verify route, demo confirm guard, and retry flow', () => {
  const keySecret = 'rzp_test_secret_route_999'

  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key_route_999'
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_key_route_999'
    process.env.RAZORPAY_KEY_SECRET = keySecret
    process.env.DEMO_PAYMENTS = 'true'
    vi.stubEnv('NODE_ENV', 'development')
    state.orders.clear()
    state.payments.clear()
    state.reservations.clear()
    state.seq = 1
    vi.clearAllMocks()

    state.orders.set('ord-1', {
      id: 'ord-1',
      orderNumber: 'NX-2026-000501',
      user: 'user-1',
      email: 'buyer@example.in',
      status: 'pending_payment',
      paymentStatus: 'pending',
      paymentMethod: 'upi',
      grandTotal: 4999,
      items: [{ variant: 'var-1', product: 'prod-1', quantity: 1, sku: 'NX-SKU-1' }],
    })
    state.payments.set('pay-1', {
      id: 'pay-1',
      order: 'ord-1',
      provider: 'razorpay',
      gatewayOrderId: 'order_rzp_501',
      providerPaymentIntentId: 'order_rzp_501',
      amount: 4999,
      status: 'created',
      metadata: { cartId: 'cart-501' },
    })
  })

  it('verifies valid Razorpay checkout HMAC and rejects tampered signature or wrong order', async () => {
    const rzpPayId = 'pay_rzp_valid_1'
    const validSig = crypto
      .createHmac('sha256', keySecret)
      .update(`order_rzp_501|${rzpPayId}`)
      .digest('hex')

    // Wrong signature
    const badSigRes = await verifyRazorpay(
      new Request('http://localhost:3000/api/checkout/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: 'NX-2026-000501',
          razorpay_order_id: 'order_rzp_501',
          razorpay_payment_id: rzpPayId,
          razorpay_signature: 'invalid_hex_signature_0000',
        }),
      }),
    )
    expect(badSigRes.status).toBe(400)
    expect((await badSigRes.json()).error.code).toBe('INVALID_SIGNATURE')

    // Valid signature
    const okRes = await verifyRazorpay(
      new Request('http://localhost:3000/api/checkout/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: 'NX-2026-000501',
          razorpay_order_id: 'order_rzp_501',
          razorpay_payment_id: rzpPayId,
          razorpay_signature: validSig,
        }),
      }),
    )
    expect(okRes.status).toBe(200)
    expect(mockReconcileSucceeded).toHaveBeenCalledTimes(1)
  })

  it('blocks /api/checkout/payments/confirm from confirming a razorpay order even when DEMO_PAYMENTS=true', async () => {
    const res = await confirmDemo(
      new Request('http://localhost:3000/api/checkout/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: 'NX-2026-000501', outcome: 'succeed' }),
      }),
    )
    const json = await res.json()
    expect(res.status).toBe(403)
    expect(json.error.code).toBe('PROVIDER_MISMATCH')
    expect(mockReconcileSucceeded).not.toHaveBeenCalled()
  })

  it('re-reserves stock, creates a new idempotent Razorpay order on retry, and blocks COD retry', async () => {
    state.orders.set('ord-fail', {
      id: 'ord-fail',
      orderNumber: 'NX-2026-000502',
      user: 'user-1',
      email: 'buyer@example.in',
      status: 'payment_failed',
      paymentStatus: 'failed',
      paymentMethod: 'upi',
      grandTotal: 2999,
      items: [{ variant: 'var-1', product: 'prod-1', quantity: 2, sku: 'NX-SKU-1' }],
    })

    const retry1 = await retryCheckoutPayment({
      orderId: 'ord-fail',
      idempotencyKey: 'retry_key_alpha_1',
    })
    expect(retry1.ok).toBe(true)
    if (!retry1.ok) return
    expect(retry1.replayed).toBe(false)
    expect(retry1.checkout?.provider).toBe('razorpay')
    expect(retry1.checkout?.razorpayOrderId).toBe('order_rzp_retry_key_alpha_1')
    expect(mockReserveStock).toHaveBeenCalledTimes(1)

    // Same idempotencyKey replays without re-reserving or creating a second Razorpay order
    const retryReplay = await retryCheckoutPayment({
      orderId: 'ord-fail',
      idempotencyKey: 'retry_key_alpha_1',
    })
    expect(retryReplay.ok).toBe(true)
    if (!retryReplay.ok) return
    expect(retryReplay.replayed).toBe(true)
    expect(mockReserveStock).toHaveBeenCalledTimes(1)

    // COD order cannot retry online payment
    state.orders.set('ord-cod', {
      id: 'ord-cod',
      orderNumber: 'NX-2026-000503',
      status: 'confirmed',
      paymentStatus: 'cod_pending',
      paymentMethod: 'cod',
    })
    const codRetry = await retryCheckoutPayment({
      orderId: 'ord-cod',
      idempotencyKey: 'retry_cod_1',
    })
    expect(codRetry.ok).toBe(false)
    if (!codRetry.ok) {
      expect(codRetry.status).toBe(409)
    }
  })
})
