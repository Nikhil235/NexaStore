import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv } from '../helpers/mock-payload-db'

const env = createMockPayloadEnv()

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
}))

vi.mock('@/hooks/revalidate', () => ({
  CACHE_TAGS: {
    PRODUCTS_LIST: 'products-list',
    product: (slug: string) => `product:${slug}`,
  },
  safeRevalidateTag: (tag: string) => env.revalidatedTags.push(tag),
  safeRevalidatePath: (path: string) => env.revalidatedPaths.push(path),
}))

import {
  InsufficientStockError,
  adjustVariantStockAtomically,
  commitOrderReservations,
  computeAvailableStock,
  linkReservationsToOrder,
  releaseExpiredReservations,
  releaseOrderReservations,
  reserveStockForOrder,
  restockOrderItems,
} from '@/lib/commerce/inventory'

describe('Inventory extended concurrency, expiry, commit & restock', () => {
  beforeEach(() => {
    env.reset()
  })

  it('computes available stock safely and clamps negatives to 0', () => {
    expect(computeAvailableStock(10, 3)).toBe(7)
    expect(computeAvailableStock(2, 5)).toBe(0)
  })

  it('prevents oversell on atomic concurrent reservations for the last available unit', async () => {
    // QA-KBD-LAST1 has stock=1, reservedStock=0
    const attempts = await Promise.all([
      reserveStockForOrder({
        orderNumber: 'NX-RACE-1',
        ttlMinutes: 15,
        items: [{ variantId: 'var_QA-KBD-LAST1', productId: 'prod_qa-limited-keyboard', quantity: 1, sku: 'QA-KBD-LAST1' }],
      }),
      reserveStockForOrder({
        orderNumber: 'NX-RACE-2',
        ttlMinutes: 15,
        items: [{ variantId: 'var_QA-KBD-LAST1', productId: 'prod_qa-limited-keyboard', quantity: 1, sku: 'QA-KBD-LAST1' }],
      }),
      reserveStockForOrder({
        orderNumber: 'NX-RACE-3',
        ttlMinutes: 15,
        items: [{ variantId: 'var_QA-KBD-LAST1', productId: 'prod_qa-limited-keyboard', quantity: 1, sku: 'QA-KBD-LAST1' }],
      }),
    ])

    const winners = attempts.filter((a) => a.ok)
    const losers = attempts.filter((a) => !a.ok)
    expect(winners).toHaveLength(1)
    expect(losers).toHaveLength(2)

    const variant = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-KBD-LAST1' } as never) as { stock: number; reservedStock: number }
    expect(variant.stock).toBe(1)
    expect(variant.reservedStock).toBe(1)
    expect(computeAvailableStock(variant.stock, variant.reservedStock)).toBe(0)
  })

  it('releases active reservations on payment failure and expires stale reservations cleanly', async () => {
    const reserved = await reserveStockForOrder({
      orderNumber: 'NX-REL-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-KBD-LOW2', productId: 'prod_qa-limited-keyboard', quantity: 2, sku: 'QA-KBD-LOW2' }],
    })
    expect(reserved.ok).toBe(true)
    if (!reserved.ok) return

    await linkReservationsToOrder(reserved.reservationIds, 'order_rel_1')
    await releaseOrderReservations('order_rel_1', 'NX-REL-1', 'Payment declined')

    const vAfterRelease = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-KBD-LOW2' } as never) as { stock: number; reservedStock: number }
    expect(vAfterRelease.stock).toBe(2)
    expect(vAfterRelease.reservedStock).toBe(0)

    // Now simulate an expired reservation
    const reserved2 = await reserveStockForOrder({
      orderNumber: 'NX-EXP-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-KBD-LOW2', productId: 'prod_qa-limited-keyboard', quantity: 1, sku: 'QA-KBD-LOW2' }],
    })
    expect(reserved2.ok).toBe(true)
    if (!reserved2.ok) return
    await env.payload.update({
      collection: 'stock-reservations',
      id: reserved2.reservationIds[0],
      data: { expiresAt: new Date(Date.now() - 60_000).toISOString() },
    } as never)

    const releasedCount = await releaseExpiredReservations()
    expect(releasedCount).toBe(1)
    const vAfterExpiry = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-KBD-LOW2' } as never) as { stock: number; reservedStock: number }
    expect(vAfterExpiry.reservedStock).toBe(0)
  })

  it('commits stock once even under parallel commit calls and restocks accurately on refund', async () => {
    const reserved = await reserveStockForOrder({
      orderNumber: 'NX-COM-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-ANC-BLK', productId: 'prod_qa-anc-headphones', quantity: 3, sku: 'QA-ANC-BLK' }],
    })
    expect(reserved.ok).toBe(true)
    if (!reserved.ok) return
    await linkReservationsToOrder(reserved.reservationIds, 'order_com_1')

    await Promise.all([
      commitOrderReservations('order_com_1', 'NX-COM-1'),
      commitOrderReservations('order_com_1', 'NX-COM-1'),
    ])

    const vCommitted = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-ANC-BLK' } as never) as { stock: number; reservedStock: number }
    expect(vCommitted.stock).toBe(7)
    expect(vCommitted.reservedStock).toBe(0)

    await restockOrderItems({
      orderNumber: 'NX-COM-1',
      items: [{ variant: 'var_QA-ANC-BLK', product: 'prod_qa-anc-headphones', quantity: 3 }],
      reason: 'refund_restock',
    })

    const vRestocked = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-ANC-BLK' } as never) as { stock: number }
    expect(vRestocked.stock).toBe(10)
  })

  it('blocks manual stock reduction below reservedStock', async () => {
    await reserveStockForOrder({
      orderNumber: 'NX-ADJ-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-KBD-LOW2', productId: 'prod_qa-limited-keyboard', quantity: 2, sku: 'QA-KBD-LOW2' }],
    })

    await expect(
      adjustVariantStockAtomically({
        variantId: 'var_QA-KBD-LOW2',
        delta: -1,
        note: 'Attempt shrink below reserved',
      }),
    ).rejects.toThrow(InsufficientStockError)
  })
})
