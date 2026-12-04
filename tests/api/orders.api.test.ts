import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { TEST_ADDRESSES, TEST_USERS } from '../fixtures/data'

const env = createMockPayloadEnv()
const cookiesMock = createNextCookiesMock()

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
}))
vi.mock('next/headers', () => ({
  cookies: async () => cookiesMock.api(),
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => env.revalidatedTags.push(t),
  revalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

import { GET as ordersListGet } from '@/app/api/orders/route'
import { GET as orderDetailGet, POST as orderActionPost } from '@/app/api/orders/[orderNumber]/route'
import { POST as trackOrderPost } from '@/app/api/orders/track/route'

describe('Orders API integration (/api/orders/*)', () => {
  beforeEach(async () => {
    env.reset()
    cookiesMock.clear()
    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_cust1_a',
        orderNumber: 'NX-2026-9001',
        invoiceNumber: 'INV-2026-9001',
        user: 'user_customer',
        email: TEST_USERS.customer.email,
        status: 'confirmed',
        paymentStatus: 'paid',
        fulfillmentStatus: 'unfulfilled',
        shippingMethod: 'standard',
        paymentMethod: 'upi',
        grandTotal: 12000,
        shippingAddress: TEST_ADDRESSES.bengaluru,
        items: [{ variant: 'var_QA-ANC-BLK', product: 'prod_qa-anc-headphones', quantity: 1, titleSnapshot: 'Headphones', sku: 'QA-ANC-BLK' }],
      },
    } as never)
  })

  it('requires auth for /api/orders list, prevents IDOR on /api/orders/[orderNumber], & supports /api/orders/track', async () => {
    await expectApiEnvelope(await ordersListGet(), 401, false)

    // Customer 2 cannot view Customer 1 order
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer2.email))
    await expectApiEnvelope(
      await orderDetailGet(new Request('http://127.0.0.1/api/orders/NX-2026-9001'), {
        params: Promise.resolve({ orderNumber: 'NX-2026-9001' }),
      }),
      403,
      false,
    )

    // Customer 1 sees order list & detail
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))
    const listJson = await expectApiEnvelope(await ordersListGet(), 200, true)
    expect((listJson.data as { orders: unknown[] }).orders).toHaveLength(1)

    await expectApiEnvelope(
      await orderDetailGet(new Request('http://127.0.0.1/api/orders/NX-2026-9001'), {
        params: Promise.resolve({ orderNumber: 'NX-2026-9001' }),
      }),
      200,
      true,
    )

    // Public order tracking with wrong vs right email
    cookiesMock.clear()
    const badTrack = await trackOrderPost(
      new Request('http://127.0.0.1/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.6.0.1' },
        body: JSON.stringify({ orderNumber: 'NX-2026-9001', email: 'wrong@example.com' }),
      }),
    )
    await expectApiEnvelope(badTrack, 404, false)

    const okTrack = await trackOrderPost(
      new Request('http://127.0.0.1/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.6.0.2' },
        body: JSON.stringify({ orderNumber: 'NX-2026-9001', email: TEST_USERS.customer.email }),
      }),
    )
    const trackJson = await expectApiEnvelope(okTrack, 200, true)
    expect((trackJson.data as { order: { status: string } }).order.status).toBe('confirmed')

    // Authenticated cancellation restores stock
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))
    const cancelRes = await orderActionPost(
      new Request('http://127.0.0.1/api/orders/NX-2026-9001', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Ordered wrong color finish' }),
      }),
      { params: Promise.resolve({ orderNumber: 'NX-2026-9001' }) },
    )
    await expectApiEnvelope(cancelRes, 200, true)
  })
})
