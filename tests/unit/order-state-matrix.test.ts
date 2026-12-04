import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALLOWED_ORDER_TRANSITIONS,
  assertOrderStatusTransition,
  canTransitionOrderStatus,
  type OrderStatus,
} from '@/lib/commerce/order-state'
import { createMockPayloadEnv } from '../helpers/mock-payload-db'

const env = createMockPayloadEnv()
let activeUser: Record<string, unknown> | null = null

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
}))

vi.mock('@/lib/app-auth', () => ({
  appAuth: {
    getCurrentUser: async () => activeUser,
  },
}))

vi.mock('@/hooks/revalidate', () => ({
  CACHE_TAGS: {
    PRODUCTS_LIST: 'products-list',
    product: (slug: string) => `product:${slug}`,
  },
  safeRevalidateTag: (t: string) => env.revalidatedTags.push(t),
  safeRevalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => env.revalidatedTags.push(t),
  revalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

import { POST as orderActionPost } from '@/app/api/orders/[orderNumber]/route'

const ALL_STATUSES: OrderStatus[] = [
  'pending_payment',
  'payment_failed',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'return_requested',
  'refunded',
]

describe('Order state transition matrix, cancellation, refund & return rules', () => {
  beforeEach(() => {
    env.reset()
    activeUser = env.tables.get('users')!.find((u) => u.email === 'qa.customer@nexastore.test')!
  })

  it('enforces exhaustive 9x9 status transition matrix accurately', () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        const expected = from === to || ALLOWED_ORDER_TRANSITIONS[from].includes(to)
        expect(canTransitionOrderStatus(from, to)).toBe(expected)
        if (expected) {
          expect(() => assertOrderStatusTransition(from, to)).not.toThrow()
        } else {
          expect(() => assertOrderStatusTransition(from, to)).toThrow()
        }
      }
    }
  })

  it('allows customer cancellation only pre-dispatch and submits return requests only post-delivery within return window', async () => {
    // 1. Confirmed order -> customer can cancel and restock
    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_cancel_1',
        orderNumber: 'NX-ORD-C1',
        user: activeUser!.id,
        email: activeUser!.email,
        status: 'confirmed',
        paymentStatus: 'paid',
        fulfillmentStatus: 'unfulfilled',
        grandTotal: 12000,
        items: [{ variant: 'var_QA-ANC-BLK', product: 'prod_qa-anc-headphones', quantity: 1, title: 'Headphones', sku: 'QA-ANC-BLK' }],
      },
    } as never)

    const cancelRes = await orderActionPost(
      new Request('http://127.0.0.1/api/orders/NX-ORD-C1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Changed my mind before dispatch' }),
      }),
      { params: Promise.resolve({ orderNumber: 'NX-ORD-C1' }) },
    )
    expect(cancelRes.status).toBe(200)
    const cancelJson = await cancelRes.json()
    expect(cancelJson.data.action).toBe('cancelled')

    // 2. Repeating on cancelled -> 409 INVALID_STATE
    const repeatRes = await orderActionPost(
      new Request('http://127.0.0.1/api/orders/NX-ORD-C1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancel again should fail' }),
      }),
      { params: Promise.resolve({ orderNumber: 'NX-ORD-C1' }) },
    )
    expect(repeatRes.status).toBe(409)

    // 3. Delivered > 14 days ago -> outside return window (409 RETURN_WINDOW_EXPIRED)
    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_expired_ret_1',
        orderNumber: 'NX-ORD-EXP1',
        user: activeUser!.id,
        email: activeUser!.email,
        status: 'delivered',
        paymentStatus: 'paid',
        fulfillmentStatus: 'delivered',
        shipment: { deliveredAt: new Date(Date.now() - 20 * 86_400_000).toISOString() },
        grandTotal: 2000,
        items: [{ variant: 'var_QA-GAN-140', product: 'prod_qa-gan-charger', quantity: 1, title: 'Charger', sku: 'QA-GAN-140' }],
      },
    } as never)
    const expiredRetRes = await orderActionPost(
      new Request('http://127.0.0.1/api/orders/NX-ORD-EXP1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Want return after 20 days since delivery' }),
      }),
      { params: Promise.resolve({ orderNumber: 'NX-ORD-EXP1' }) },
    )
    expect(expiredRetRes.status).toBe(409)
    const expJson = await expiredRetRes.json()
    expect(expJson.error.code).toBe('RETURN_WINDOW_EXPIRED')

    // 4. Delivered today -> customer return request succeeds
    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_deliv_1',
        orderNumber: 'NX-ORD-D1',
        user: activeUser!.id,
        email: activeUser!.email,
        status: 'delivered',
        paymentStatus: 'paid',
        fulfillmentStatus: 'delivered',
        shipment: { deliveredAt: new Date().toISOString() },
        grandTotal: 2000,
        items: [{ variant: 'var_QA-GAN-140', product: 'prod_qa-gan-charger', quantity: 1, title: 'Charger', sku: 'QA-GAN-140' }],
      },
    } as never)
    const validReturnRes = await orderActionPost(
      new Request('http://127.0.0.1/api/orders/NX-ORD-D1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'USB-C port 2 not outputting fast charge', resolutionType: 'refund' }),
      }),
      { params: Promise.resolve({ orderNumber: 'NX-ORD-D1' }) },
    )
    expect(validReturnRes.status).toBe(200)
    const retJson = await validReturnRes.json()
    expect(retJson.data.action).toBe('return_requested')
  })
})
