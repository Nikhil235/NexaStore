import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'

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

import { GET as cartGet, DELETE as cartClear } from '@/app/api/cart/route'
import { POST as addItemPost } from '@/app/api/cart/items/route'
import { PATCH as updateItemPatch, DELETE as deleteItemDelete } from '@/app/api/cart/items/[itemId]/route'
import { POST as applyCouponPost, DELETE as removeCouponDelete } from '@/app/api/cart/coupon/route'

describe('Cart & Coupon API integration (/api/cart/*)', () => {
  beforeEach(() => {
    env.reset()
    cookiesMock.clear()
  })

  it('adds, updates, enforces stock limits, applies/removes coupons & clears cart', async () => {
    await expectApiEnvelope(await cartGet(), 200, true)

    // Attempt out-of-stock variant -> 409
    const oosRes = await addItemPost(
      new Request('http://127.0.0.1/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId: 'var_QA-KBD-ZERO', quantity: 1 }),
      }),
    )
    await expectApiEnvelope(oosRes, 409, false)

    // Add valid GaN charger qty 1
    const addRes = await addItemPost(
      new Request('http://127.0.0.1/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId: 'var_QA-GAN-140', quantity: 1 }),
      }),
    )
    const addedJson = await expectApiEnvelope(addRes, 201, true)
    const items = (addedJson.data as { cart: { items: Array<{ id: string; variantId: string }> } }).cart.items
    expect(items).toHaveLength(1)
    const targetItemKey = items[0].id || items[0].variantId

    // Coupon below min order (QAMIN5000 requires ₹5000, cart is ₹2000) -> 422
    const lowMinCoupon = await applyCouponPost(
      new Request('http://127.0.0.1/api/cart/coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'QAMIN5000' }),
      }),
    )
    await expectApiEnvelope(lowMinCoupon, 422, false)

    // Expired coupon -> 422
    const expiredCoupon = await applyCouponPost(
      new Request('http://127.0.0.1/api/cart/coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'QAEXPIRED' }),
      }),
    )
    await expectApiEnvelope(expiredCoupon, 422, false)

    // Update qty to 2 (₹4000) and apply valid QA10PCT
    const updRes = await updateItemPatch(
      new Request(`http://127.0.0.1/api/cart/items/${targetItemKey}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: 2 }),
      }),
      { params: Promise.resolve({ itemId: targetItemKey }) },
    )
    await expectApiEnvelope(updRes, 200, true)

    const validCoupon = await applyCouponPost(
      new Request('http://127.0.0.1/api/cart/coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'QA10PCT' }),
      }),
    )
    const cJson = await expectApiEnvelope(validCoupon, 200, true)
    expect((cJson.data as { cart: { quote: { discountTotal: number } } }).cart.quote.discountTotal).toBe(400)

    await expectApiEnvelope(await removeCouponDelete(), 200, true)
    await expectApiEnvelope(
      await deleteItemDelete(new Request('http://127.0.0.1/api/cart/items/x'), {
        params: Promise.resolve({ itemId: targetItemKey }),
      }),
      200,
      true,
    )
    await expectApiEnvelope(await cartClear(), 200, true)
  })
})
