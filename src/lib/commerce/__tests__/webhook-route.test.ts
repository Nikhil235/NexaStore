import crypto from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  webhookDocs,
  paymentDocs,
  mockPayload,
  mockReconcileSucceeded,
  mockReconcileFailed,
  mockReconcileRefunded,
} = vi.hoisted(() => {
  const webhooks = new Map<string, Record<string, unknown>>()
  const payments: Array<Record<string, unknown>> = []
  let seq = 1

  const payload = {
    find: vi.fn(async ({ collection, where }: { collection: string; where?: Record<string, unknown> }) => {
      if (collection === 'webhook-events') {
        const targetId = (where?.eventId as { equals?: string } | undefined)?.equals
        const docs = Array.from(webhooks.values()).filter((d) => !targetId || d.eventId === targetId)
        return { docs }
      }
      if (collection === 'payments') {
        return { docs: payments }
      }
      return { docs: [] }
    }),
    create: vi.fn(async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
      const id = `wh-${seq++}`
      const doc = { id, ...data }
      if (collection === 'webhook-events') {
        webhooks.set(id, doc)
      }
      return doc
    }),
    update: vi.fn(async ({ collection, id, data }: { collection: string; id: string; data: Record<string, unknown> }) => {
      if (collection === 'webhook-events') {
        const next = { ...(webhooks.get(id) ?? {}), ...data }
        webhooks.set(id, next)
        return next
      }
      return { id, ...data }
    }),
  }

  return {
    webhookDocs: webhooks,
    paymentDocs: payments,
    mockPayload: payload,
    mockReconcileSucceeded: vi.fn(async () => ({ id: 'ord-1', status: 'confirmed' })),
    mockReconcileFailed: vi.fn(async () => ({ id: 'ord-1', status: 'pending_payment' })),
    mockReconcileRefunded: vi.fn(async () => ({ id: 'ord-1', status: 'refunded' })),
  }
})

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => mockPayload,
}))

vi.mock('@/lib/commerce/payments', async () => {
  const cryptoMod = await import('../payment-crypto')
  return {
    verifyWebhookSignature: cryptoMod.verifyGatewayWebhookSignature,
    reconcilePaymentSucceeded: mockReconcileSucceeded,
    reconcilePaymentFailed: mockReconcileFailed,
    reconcilePaymentRefunded: mockReconcileRefunded,
  }
})

import { POST } from '@/app/api/webhooks/payments/route'

function signRazorpay(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex')
}

describe('POST /api/webhooks/payments', () => {
  const webhookSecret = 'whsec_test_razorpay_123'

  beforeEach(() => {
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret
    webhookDocs.clear()
    paymentDocs.length = 0
    vi.clearAllMocks()
  })

  it('rejects unsigned requests with 401 INVALID_SIGNATURE', async () => {
    const req = new Request('http://localhost:3000/api/webhooks/payments', {
      method: 'POST',
      body: JSON.stringify({ event: 'payment.captured' }),
    })
    const res = await POST(req)
    const json = await res.json()
    expect(res.status).toBe(401)
    expect(json.success).toBe(false)
    expect(json.error.code).toBe('INVALID_SIGNATURE')
  })

  it('rejects tampered Razorpay signatures with 401 INVALID_SIGNATURE', async () => {
    const req = new Request('http://localhost:3000/api/webhooks/payments', {
      method: 'POST',
      headers: { 'x-razorpay-signature': 'deadbeef' },
      body: JSON.stringify({ event: 'payment.captured' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('processes signed payment.captured once and deduplicates replayed x-razorpay-event-id', async () => {
    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_100',
            order_id: 'order_rzp_100',
            amount: 1899900,
            notes: { orderId: 'ord-1' },
          },
        },
      },
    })
    const sig = signRazorpay(rawBody, webhookSecret)

    const first = await POST(
      new Request('http://localhost:3000/api/webhooks/payments', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': sig,
          'x-razorpay-event-id': 'evt_rzp_001',
        },
        body: rawBody,
      }),
    )
    const firstJson = await first.json()
    expect(first.status).toBe(200)
    expect(firstJson.data.status).toBe('processed')
    expect(mockReconcileSucceeded).toHaveBeenCalledTimes(1)

    const replay = await POST(
      new Request('http://localhost:3000/api/webhooks/payments', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': sig,
          'x-razorpay-event-id': 'evt_rzp_001',
        },
        body: rawBody,
      }),
    )
    const replayJson = await replay.json()
    expect(replay.status).toBe(200)
    expect(replayJson.data.deduplicated).toBe(true)
    expect(mockReconcileSucceeded).toHaveBeenCalledTimes(1)
  })

  it('routes signed order.paid, payment.failed, and refund.processed events accurately', async () => {
    const events = [
      {
        id: 'evt_order_paid',
        body: {
          event: 'order.paid',
          payload: { order: { entity: { id: 'order_rzp_200', notes: { orderId: 'ord-2' } } } },
        },
      },
      {
        id: 'evt_pay_failed',
        body: {
          event: 'payment.failed',
          payload: {
            payment: {
              entity: {
                id: 'pay_fail_200',
                order_id: 'order_rzp_200',
                error_description: 'UPI declined',
                notes: { orderId: 'ord-2' },
              },
            },
          },
        },
      },
      {
        id: 'evt_refund_proc',
        body: {
          event: 'refund.processed',
          payload: {
            refund: {
              entity: {
                id: 'rfnd_200',
                payment_id: 'pay_rzp_200',
                order_id: 'order_rzp_200',
                amount: 1299900,
                notes: { orderId: 'ord-2' },
              },
            },
          },
        },
      },
    ]

    for (const e of events) {
      const raw = JSON.stringify(e.body)
      const res = await POST(
        new Request('http://localhost:3000/api/webhooks/payments', {
          method: 'POST',
          headers: {
            'x-razorpay-signature': signRazorpay(raw, webhookSecret),
            'x-razorpay-event-id': e.id,
          },
          body: raw,
        }),
      )
      expect(res.status).toBe(200)
    }

    expect(mockReconcileSucceeded).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'ord-2',
        expectedCurrency: null,
      }),
    )
    expect(mockReconcileFailed).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'ord-2', failureReason: 'UPI declined' }),
    )
    expect(mockReconcileRefunded).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'ord-2', refundAmountInr: 12999, gatewayRefundId: 'rfnd_200' }),
    )
  })

  it('handles concurrent duplicate webhook eventId unique-constraint races cleanly as deduplicated', async () => {
    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_race_1',
            order_id: 'order_race_1',
            amount: 500000,
            currency: 'INR',
            notes: { orderId: 'ord-race' },
          },
        },
      },
    })
    const sig = signRazorpay(rawBody, webhookSecret)

    // Simulate find returning empty first, then create throwing unique constraint after race inserts row
    mockPayload.create.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => {
      webhookDocs.set('wh-raced', { id: 'wh-raced', ...data })
      throw new Error('UNIQUE constraint failed: webhook_events.event_id')
    })

    const res = await POST(
      new Request('http://localhost:3000/api/webhooks/payments', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': sig,
          'x-razorpay-event-id': 'evt_race_001',
        },
        body: rawBody,
      }),
    )
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json.data.deduplicated).toBe(true)
    expect(mockReconcileSucceeded).not.toHaveBeenCalled()
  })
})
