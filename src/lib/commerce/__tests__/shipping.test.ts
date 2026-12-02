import crypto from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockState, mockPayload } = vi.hoisted(() => {
  const state = {
    orders: new Map<string, Record<string, unknown>>(),
    webhookEvents: new Map<string, Record<string, unknown>>(),
    auditLogs: [] as Array<Record<string, unknown>>,
    emails: [] as Array<{ to: string; subject: string; eventType?: string; idempotencyKey?: string }>,
  }

  const payload = {
    find: vi.fn(
      async ({
        collection,
        where,
      }: {
        collection: string
        where?: Record<string, { equals?: string }>
      }) => {
        if (collection === 'orders') {
          const orderNum = where?.orderNumber?.equals
          const trackingNum = where?.['shipment.trackingNumber']?.equals
          const match = Array.from(state.orders.values()).filter((o) => {
            if (orderNum) return o.orderNumber === orderNum
            if (trackingNum) {
              return (o.shipment as Record<string, unknown> | undefined)?.trackingNumber === trackingNum
            }
            return false
          })
          return { docs: match, totalDocs: match.length }
        }
        if (collection === 'webhook-events') {
          const evtId = where?.eventId?.equals
          const found = evtId && state.webhookEvents.has(evtId) ? [state.webhookEvents.get(evtId)!] : []
          return { docs: found, totalDocs: found.length }
        }
        return { docs: [], totalDocs: 0 }
      },
    ),
    create: vi.fn(
      async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
        if (collection === 'webhook-events') {
          const id = `wh-${state.webhookEvents.size + 1}`
          const doc = { id, ...data }
          state.webhookEvents.set(String(data.eventId), doc)
          return doc
        }
        return { id: 'created-1', ...data }
      },
    ),
    update: vi.fn(
      async ({
        collection,
        id,
        data,
      }: {
        collection: string
        id: string
        data: Record<string, unknown>
      }) => {
        if (collection === 'orders') {
          const existing = state.orders.get(id)
          if (!existing) throw new Error('Order not found')
          const next = { ...existing, ...data }
          state.orders.set(id, next)
          return next
        }
        if (collection === 'webhook-events') {
          for (const [evtId, evt] of state.webhookEvents.entries()) {
            if (evt.id === id) {
              const next = { ...evt, ...data }
              state.webhookEvents.set(evtId, next)
              return next
            }
          }
        }
        return data
      },
    ),
  }

  return { mockState: state, mockPayload: payload }
})

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => mockPayload,
}))

vi.mock('@/hooks/revalidate', () => ({
  CACHE_TAGS: { PRODUCTS_LIST: 'products-list' },
  safeRevalidatePath: vi.fn(),
  safeRevalidateTag: vi.fn(),
}))

vi.mock('../audit', () => ({
  writeAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockState.auditLogs.push(entry)
  }),
}))

vi.mock('../email', () => ({
  buildEmailStoreContext: vi.fn(async () => ({
    storeName: 'NexaStore India',
    supportEmail: 'concierge@nexastore.in',
    supportPhone: '+91 80 4123 9800',
    warehouseCity: 'Bengaluru',
    storeGstin: '29AABCN4821M1Z5',
  })),
  sendTransactionalEmail: vi.fn(
    async (mail: { to: string; subject: string; eventType?: string; idempotencyKey?: string }) => {
      mockState.emails.push(mail)
      return { delivered: false, provider: 'dev_console_adapter' as const }
    },
  ),
}))

import {
  buildCarrierTrackingUrl,
  reconcileShippingWebhookEvent,
  verifyShippingWebhookSignature,
} from '../shipping'
import { POST as shippingWebhookPOST } from '@/app/api/webhooks/shipping/route'

describe('Courier tracking links, shipping webhook verification & reconciliation', () => {
  const originalSecret = process.env.SHIPPING_WEBHOOK_SECRET

  beforeEach(() => {
    mockState.orders.clear()
    mockState.webhookEvents.clear()
    mockState.auditLogs.length = 0
    mockState.emails.length = 0
    process.env.SHIPPING_WEBHOOK_SECRET = 'ship_sec_test_123'
  })

  it('builds tracking URLs for supported carriers and skips Manual/blank AWB', () => {
    expect(buildCarrierTrackingUrl('Delhivery', 'DLVR 123')).toBe(
      'https://www.delhivery.com/track/package/DLVR%20123',
    )
    expect(buildCarrierTrackingUrl('Shiprocket', 'SR9981')).toBe(
      'https://shiprocket.co/tracking/SR9981',
    )
    expect(buildCarrierTrackingUrl('BlueDart', 'BD7744')).toBe(
      'https://www.bluedart.com/tracking?trackFor=0&trackNo=BD7744',
    )
    expect(buildCarrierTrackingUrl('Manual', 'MAN123')).toBeNull()
    expect(buildCarrierTrackingUrl('Delhivery', '   ')).toBeNull()
  })

  it('verifies HMAC-SHA256 shipping webhook signatures (raw hex & sha256= prefix)', () => {
    const body = JSON.stringify({ eventId: 'evt_ship_1', status: 'shipped' })
    const valid = crypto.createHmac('sha256', 'ship_sec_test_123').update(body).digest('hex')

    expect(verifyShippingWebhookSignature(body, valid, 'ship_sec_test_123')).toBe(true)
    expect(verifyShippingWebhookSignature(body, `sha256=${valid}`, 'ship_sec_test_123')).toBe(true)
    expect(verifyShippingWebhookSignature(`${body} `, valid, 'ship_sec_test_123')).toBe(false)
    expect(verifyShippingWebhookSignature(body, valid, '')).toBe(false)
  })

  it('transitions order through shipped -> delivered, marks COD collected, and sends one email per state change', async () => {
    mockState.orders.set('ord-ship-1', {
      id: 'ord-ship-1',
      orderNumber: 'NX-2026-000901',
      invoiceNumber: 'NX-INV-2026-000901',
      email: 'codbuyer@example.in',
      status: 'confirmed',
      fulfillmentStatus: 'packed',
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      subtotal: 4999,
      grandTotal: 5078,
      shipment: {},
      items: [],
    })

    const shipped = await reconcileShippingWebhookEvent({
      orderNumber: 'NX-2026-000901',
      carrier: 'Delhivery',
      trackingNumber: 'DLVR55501',
      status: 'shipped',
      estimatedDelivery: '2 days',
    })

    expect(shipped.status).toBe('shipped')
    expect(shipped.fulfillmentStatus).toBe('shipped')
    expect((shipped.shipment as Record<string, unknown>).trackingUrl).toBe(
      'https://www.delhivery.com/track/package/DLVR55501',
    )
    expect(mockState.emails).toHaveLength(1)
    expect(mockState.emails[0].eventType).toBe('shipment_dispatched')

    // Re-applying shipped stays silent
    await reconcileShippingWebhookEvent({
      orderNumber: 'NX-2026-000901',
      carrier: 'Delhivery',
      trackingNumber: 'DLVR55501',
      status: 'shipped',
    })
    expect(mockState.emails).toHaveLength(1)

    // Delivering a COD order transitions paymentStatus to cod_collected and emails once
    const delivered = await reconcileShippingWebhookEvent({
      trackingNumber: 'DLVR55501',
      status: 'delivered',
    })
    expect(delivered.status).toBe('delivered')
    expect(delivered.fulfillmentStatus).toBe('delivered')
    expect(delivered.paymentStatus).toBe('cod_collected')
    expect(mockState.emails).toHaveLength(2)
    expect(mockState.emails[1].eventType).toBe('order_delivered')
  })

  it('handles POST /api/webhooks/shipping auth, signature checks, reconciliation & replay deduplication', async () => {
    delete process.env.SHIPPING_WEBHOOK_SECRET
    const unconfigured = await shippingWebhookPOST(
      new Request('http://localhost/api/webhooks/shipping', { method: 'POST', body: '{}' }),
    )
    expect(unconfigured.status).toBe(503)

    process.env.SHIPPING_WEBHOOK_SECRET = 'ship_sec_test_123'
    const badSig = await shippingWebhookPOST(
      new Request('http://localhost/api/webhooks/shipping', {
        method: 'POST',
        headers: { 'x-shipping-signature': 'wrong' },
        body: '{}',
      }),
    )
    expect(badSig.status).toBe(401)

    mockState.orders.set('ord-wh-1', {
      id: 'ord-wh-1',
      orderNumber: 'NX-2026-000902',
      email: 'whbuyer@example.in',
      status: 'confirmed',
      fulfillmentStatus: 'packed',
      paymentMethod: 'upi',
      paymentStatus: 'paid',
      subtotal: 2999,
      grandTotal: 2999,
      shipment: {},
      items: [],
    })

    const payloadBody = JSON.stringify({
      eventId: 'evt_courier_100',
      orderNumber: 'NX-2026-000902',
      carrier: 'BlueDart',
      trackingNumber: 'BD880011',
      status: 'shipped',
    })
    const sig = crypto.createHmac('sha256', 'ship_sec_test_123').update(payloadBody).digest('hex')

    const okRes = await shippingWebhookPOST(
      new Request('http://localhost/api/webhooks/shipping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shipping-signature': `sha256=${sig}` },
        body: payloadBody,
      }),
    )
    expect(okRes.status).toBe(200)
    const okJson = (await okRes.json()) as { data: { deduplicated: boolean; status: string } }
    expect(okJson.data.deduplicated).toBe(false)
    expect(okJson.data.status).toBe('shipped')

    // Replaying same eventId returns deduplicated: true without re-running reconciliation
    const replayRes = await shippingWebhookPOST(
      new Request('http://localhost/api/webhooks/shipping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shipping-signature': sig },
        body: payloadBody,
      }),
    )
    expect(replayRes.status).toBe(200)
    const replayJson = (await replayRes.json()) as { data: { deduplicated: boolean } }
    expect(replayJson.data.deduplicated).toBe(true)
    expect(mockState.emails).toHaveLength(1)

    process.env.SHIPPING_WEBHOOK_SECRET = originalSecret
  })
})
