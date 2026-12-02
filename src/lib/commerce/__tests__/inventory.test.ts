import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>

const db: {
  variants: Map<string, Row>
  reservations: Map<string, Row>
  movements: Row[]
  seq: number
} = {
  variants: new Map(),
  reservations: new Map(),
  movements: [],
  seq: 1,
}

const mockPayload = {
  findByID: vi.fn(async ({ collection, id }: { collection: string; id: string }) => {
    if (collection === 'product-variants') {
      const v = db.variants.get(id)
      if (!v) throw new Error(`Variant ${id} not found`)
      return { ...v }
    }
    throw new Error(`Unexpected findByID on ${collection}`)
  }),
  find: vi.fn(async ({ collection, where }: { collection: string; where?: Row }) => {
    if (collection === 'stock-reservations') {
      const docs = Array.from(db.reservations.values()).filter((r) => {
        if (!where || !Array.isArray(where.and)) return true
        return where.and.every((cond: Row) => {
          if (cond.status && typeof cond.status === 'object' && 'equals' in cond.status) {
            return r.status === (cond.status as Row).equals
          }
          if (cond.order && typeof cond.order === 'object' && 'equals' in cond.order) {
            return r.order === (cond.order as Row).equals
          }
          if (cond.expiresAt && typeof cond.expiresAt === 'object' && 'less_than' in cond.expiresAt) {
            return String(r.expiresAt) < String((cond.expiresAt as Row).less_than)
          }
          return true
        })
      })
      return { docs }
    }
    return { docs: [] }
  }),
  create: vi.fn(async ({ collection, data }: { collection: string; data: Row }) => {
    const id = `${collection}-${db.seq++}`
    const doc = { id, ...data }
    if (collection === 'stock-reservations') {
      db.reservations.set(id, doc)
    } else if (collection === 'inventory-movements') {
      db.movements.push(doc)
    }
    return doc
  }),
  update: vi.fn(async ({ collection, id, data }: { collection: string; id: string; data: Row }) => {
    if (collection === 'product-variants') {
      const prev = db.variants.get(id) ?? {}
      const next = { ...prev, ...data }
      db.variants.set(id, next)
      return next
    }
    if (collection === 'stock-reservations') {
      const prev = db.reservations.get(id) ?? {}
      const next = { ...prev, ...data }
      db.reservations.set(id, next)
      return next
    }
    return { id, ...data }
  }),
  db: {
    client: {
      execute: vi.fn(async ({ sql, args = [] }: { sql: string; args?: unknown[] }) => {
        if (sql.includes('UPDATE product_variants') && sql.includes('reserved_stock = COALESCE(reserved_stock, 0) +')) {
          const [qty, , id, minQty] = args as [number, string, string, number]
          const v = db.variants.get(String(id))
          if (!v || v.isActive === false) return { rowsAffected: 0 }
          const avail = Number(v.stock ?? 0) - Number(v.reservedStock ?? 0)
          if (avail < Number(minQty)) return { rowsAffected: 0 }
          v.reservedStock = Number(v.reservedStock ?? 0) + Number(qty)
          return { rowsAffected: 1 }
        }
        if (sql.includes('UPDATE stock_reservations SET status =')) {
          const [nextStatus, , id] = args as [string, string, string]
          const r = db.reservations.get(String(id))
          if (!r || r.status !== 'active') return { rowsAffected: 0 }
          r.status = nextStatus
          return { rowsAffected: 1 }
        }
        if (sql.includes('SET stock = GREATEST(0, COALESCE(stock, 0) - ?)')) {
          const [qty, resQty, , id] = args as [number, number, string, string]
          const v = db.variants.get(String(id))
          if (!v) return { rowsAffected: 0 }
          v.stock = Math.max(0, Number(v.stock ?? 0) - Number(qty))
          v.reservedStock = Math.max(0, Number(v.reservedStock ?? 0) - Number(resQty))
          return { rowsAffected: 1 }
        }
        if (sql.includes('SET reserved_stock = GREATEST(0, COALESCE(reserved_stock, 0) - ?)')) {
          const [qty, , id] = args as [number, string, string]
          const v = db.variants.get(String(id))
          if (!v) return { rowsAffected: 0 }
          v.reservedStock = Math.max(0, Number(v.reservedStock ?? 0) - Number(qty))
          return { rowsAffected: 1 }
        }
        if (sql.includes('COALESCE(reserved_stock, 0)') && sql.includes('SET stock = COALESCE(stock, 0) + ?')) {
          const [delta, , id] = args as [number, string, string, number, number]
          const v = db.variants.get(String(id))
          if (!v) return { rowsAffected: 0 }
          const next = Number(v.stock ?? 0) + Number(delta)
          const reserved = Number(v.reservedStock ?? 0)
          if (next < 0 || next < reserved) return { rowsAffected: 0 }
          v.stock = next
          return { rowsAffected: 1 }
        }
        if (sql.includes('SET stock = COALESCE(stock, 0) + ?')) {
          const [qty, , id] = args as [number, string, string]
          const v = db.variants.get(String(id))
          if (!v) return { rowsAffected: 0 }
          v.stock = Number(v.stock ?? 0) + Number(qty)
          return { rowsAffected: 1 }
        }
        return { rowsAffected: 0 }
      }),
    },
  },
}

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => mockPayload,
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
} from '../inventory'

describe('Inventory reservation, commit, expiry & restock', () => {
  beforeEach(() => {
    db.variants.clear()
    db.reservations.clear()
    db.movements = []
    db.seq = 1
    vi.clearAllMocks()

    db.variants.set('var-1', {
      id: 'var-1',
      product: 'prod-1',
      sku: 'SKU-1',
      stock: 5,
      reservedStock: 0,
      isActive: true,
    })
    db.variants.set('var-2', {
      id: 'var-2',
      product: 'prod-2',
      sku: 'SKU-2',
      stock: 2,
      reservedStock: 1,
      isActive: true,
    })
  })

  it('computes available stock safely', () => {
    expect(computeAvailableStock(10, 3)).toBe(7)
    expect(computeAvailableStock(2, 5)).toBe(0)
  })

  it('reserves, links, and commits stock while writing ledger movements', async () => {
    const res = await reserveStockForOrder({
      orderNumber: 'NX-2026-000101',
      cartId: 'cart-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var-1', productId: 'prod-1', quantity: 2, sku: 'SKU-1' }],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(db.variants.get('var-1')?.reservedStock).toBe(2)
    await linkReservationsToOrder(res.reservationIds, 'order-1')
    expect(db.reservations.get(res.reservationIds[0])?.order).toBe('order-1')

    await commitOrderReservations('order-1', 'NX-2026-000101')
    expect(db.variants.get('var-1')?.stock).toBe(3)
    expect(db.variants.get('var-1')?.reservedStock).toBe(0)
    expect(db.reservations.get(res.reservationIds[0])?.status).toBe('committed')
    expect(db.movements.some((m) => m.reason === 'order_paid' && m.changeQuantity === -2)).toBe(true)
  })

  it('rolls back earlier item reservations when a subsequent item lacks stock', async () => {
    const res = await reserveStockForOrder({
      orderNumber: 'NX-2026-000102',
      ttlMinutes: 15,
      items: [
        { variantId: 'var-1', productId: 'prod-1', quantity: 3, sku: 'SKU-1' },
        { variantId: 'var-2', productId: 'prod-2', quantity: 2, sku: 'SKU-2' }, // only 1 available!
      ],
    })
    expect(res.ok).toBe(false)
    expect(db.variants.get('var-1')?.reservedStock).toBe(0)
    expect(Array.from(db.reservations.values()).every((r) => r.status === 'released')).toBe(true)
  })

  it('releases active reservations on payment failure/cancel and restores stock on refund', async () => {
    const res = await reserveStockForOrder({
      orderId: 'order-2',
      orderNumber: 'NX-2026-000103',
      ttlMinutes: 15,
      items: [{ variantId: 'var-1', productId: 'prod-1', quantity: 2, sku: 'SKU-1' }],
    })
    expect(res.ok).toBe(true)

    await releaseOrderReservations('order-2', 'NX-2026-000103', 'Payment cancelled')
    expect(db.variants.get('var-1')?.reservedStock).toBe(0)
    expect(db.variants.get('var-1')?.stock).toBe(5)

    await restockOrderItems({
      orderNumber: 'NX-2026-000103',
      items: [{ variant: 'var-1', product: 'prod-1', quantity: 2 }],
      reason: 'refund_restock',
    })
    expect(db.variants.get('var-1')?.stock).toBe(7)
  })

  it('expires stale reservations automatically', async () => {
    db.variants.set('var-1', {
      id: 'var-1',
      product: 'prod-1',
      sku: 'SKU-1',
      stock: 5,
      reservedStock: 2,
      isActive: true,
    })
    db.reservations.set('res-stale', {
      id: 'res-stale',
      reservationKey: 'res_old',
      variant: 'var-1',
      quantity: 2,
      status: 'active',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    })

    const released = await releaseExpiredReservations()
    expect(released).toBe(1)
    expect(db.variants.get('var-1')?.reservedStock).toBe(0)
    expect(db.reservations.get('res-stale')?.status).toBe('expired')
  })

  it('prevents overselling under concurrent reservation attempts and prevents duplicate commits', async () => {
    // var-2 has stock=2, reservedStock=1 => only 1 available unit left
    const [attemptA, attemptB] = await Promise.all([
      reserveStockForOrder({
        orderId: 'ord-a',
        orderNumber: 'NX-2026-000201',
        ttlMinutes: 15,
        items: [{ variantId: 'var-2', productId: 'prod-2', quantity: 1, sku: 'SKU-2' }],
      }),
      reserveStockForOrder({
        orderId: 'ord-b',
        orderNumber: 'NX-2026-000202',
        ttlMinutes: 15,
        items: [{ variantId: 'var-2', productId: 'prod-2', quantity: 1, sku: 'SKU-2' }],
      }),
    ])

    const outcomes = [attemptA.ok, attemptB.ok].sort()
    expect(outcomes).toEqual([false, true])
    expect(db.variants.get('var-2')?.reservedStock).toBe(2)

    const winnerOrderId = attemptA.ok ? 'ord-a' : 'ord-b'
    const winnerOrderNum = attemptA.ok ? 'NX-2026-000201' : 'NX-2026-000202'

    // Calling commitOrderReservations twice must only decrement stock once
    await Promise.all([
      commitOrderReservations(winnerOrderId, winnerOrderNum),
      commitOrderReservations(winnerOrderId, winnerOrderNum),
    ])
    expect(db.variants.get('var-2')?.stock).toBe(1)
    expect(db.variants.get('var-2')?.reservedStock).toBe(1)
  })

  it('performs atomic manual stock adjustments and rejects decrements below reserved stock', async () => {
    // var-2 starts with stock=2, reservedStock=1
    const added = await adjustVariantStockAtomically({
      variantId: 'var-2',
      delta: 5,
      note: 'Incoming shipment',
      actorId: 'admin-1',
    })
    expect(added.previousStock).toBe(2)
    expect(added.newStock).toBe(7)
    expect(db.variants.get('var-2')?.stock).toBe(7)

    const removed = await adjustVariantStockAtomically({
      variantId: 'var-2',
      delta: -6,
      note: 'Damaged cartons',
      actorId: 'admin-1',
    })
    expect(removed.newStock).toBe(1)

    await expect(
      adjustVariantStockAtomically({
        variantId: 'var-2',
        delta: -1,
        note: 'Cannot violate reserved stock',
        actorId: 'admin-1',
      }),
    ).rejects.toBeInstanceOf(InsufficientStockError)
    expect(db.variants.get('var-2')?.stock).toBe(1)
  })
})
