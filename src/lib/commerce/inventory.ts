import 'server-only'
import crypto from 'crypto'
import { extractRelationId } from '@/access/roles'
import { CACHE_TAGS, safeRevalidatePath, safeRevalidateTag } from '@/hooks/revalidate'
import { getPayloadClient } from '@/lib/payload'
import { runInBackground } from './background'
import { restoreOrderCredits } from './credits'
import { getRawSqlClient, type RawSqlClient } from './sql-client'

export { getRawSqlClient, type RawSqlClient }

async function syncProductStockAfterRawSql(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  productId: string,
) {
  if (!productId) return
  try {
    const variantsRes = await payload.find({
      collection: 'product-variants',
      overrideAccess: true,
      depth: 0,
      limit: 200,
      where: {
        and: [{ product: { equals: productId } }, { isActive: { equals: true } }],
      },
    })
    let totalAvailable = 0
    for (const v of variantsRes.docs as unknown as Array<Record<string, unknown>>) {
      totalAvailable += computeAvailableStock(Number(v.stock ?? 0), Number(v.reservedStock ?? 0))
    }
    const updated = (await payload.update({
      collection: 'products',
      id: productId,
      overrideAccess: true,
      depth: 0,
      data: { totalStock: totalAvailable },
      context: { skipProductSync: true },
    })) as unknown as { slug?: string | null }

    safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
    if (updated?.slug) {
      safeRevalidateTag(CACHE_TAGS.product(updated.slug))
      safeRevalidatePath(`/products/${updated.slug}`)
    }
    safeRevalidatePath('/')
    safeRevalidatePath('/products')
  } catch {
    // Non-fatal if product was deleted or outside request context
  }
}

export function computeAvailableStock(stock: number, reservedStock: number): number {
  return Math.max(0, (Number(stock) || 0) - (Number(reservedStock) || 0))
}

async function claimReservationAtomically(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  reservationId: string,
  nextStatus: 'committed' | 'released' | 'expired',
): Promise<boolean> {
  const sqlClient = getRawSqlClient(payload)
  if (sqlClient) {
    const res = await sqlClient.execute({
      sql: `UPDATE stock_reservations SET status = ?, updated_at = ? WHERE id = ? AND status = 'active'`,
      args: [nextStatus, new Date().toISOString(), reservationId],
    })
    return (res.rowsAffected ?? 0) === 1
  }

  // Fallback for mocked Payload clients without raw SQL
  const current = await payload.find({
    collection: 'stock-reservations',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: {
      and: [{ id: { equals: reservationId } }, { status: { equals: 'active' } }],
    },
  })
  const match = (current.docs as unknown as Array<Record<string, unknown>>).find(
    (d) => String(d.id) === reservationId && d.status === 'active',
  )
  if (!match) return false
  await payload.update({
    collection: 'stock-reservations',
    id: reservationId,
    overrideAccess: true,
    data: { status: nextStatus },
  })
  return true
}

export async function releaseExpiredReservations(): Promise<number> {
  const payload = await getPayloadClient()
  const sqlClient = getRawSqlClient(payload)
  const nowIso = new Date().toISOString()
  const expired = await payload.find({
    collection: 'stock-reservations',
    overrideAccess: true,
    depth: 0,
    limit: 100,
    where: {
      and: [
        { status: { equals: 'active' } },
        { expiresAt: { less_than: nowIso } },
      ],
    },
  })

  let releasedCount = 0
  const expiredOrderIds = new Set<string>()
  for (const resDoc of expired.docs as unknown as Array<Record<string, unknown>>) {
    const reservationId = String(resDoc.id)
    const variantId = extractRelationId(resDoc.variant)
    const orderId = extractRelationId(resDoc.order)
    const qty = Number(resDoc.quantity ?? 0)
    try {
      const claimed = await claimReservationAtomically(payload, reservationId, 'expired')
      if (!claimed) continue
      if (orderId) expiredOrderIds.add(String(orderId))

      if (variantId && qty > 0) {
        const variant = (await payload.findByID({
          collection: 'product-variants',
          id: String(variantId),
          overrideAccess: true,
          depth: 0,
        })) as unknown as Record<string, unknown>
        const productId = String(extractRelationId(variant.product) ?? '')

        if (sqlClient) {
          await sqlClient.execute({
            sql: `UPDATE product_variants SET reserved_stock = GREATEST(0, COALESCE(reserved_stock, 0) - ?), updated_at = ? WHERE id = ?`,
            args: [qty, new Date().toISOString(), String(variantId)],
          })
          await syncProductStockAfterRawSql(payload, productId)
        } else {
          const currentReserved = Number(variant.reservedStock ?? 0)
          const nextReserved = Math.max(0, currentReserved - qty)
          await payload.update({
            collection: 'product-variants',
            id: String(variantId),
            overrideAccess: true,
            data: { reservedStock: nextReserved },
          })
        }

        await payload.create({
          collection: 'inventory-movements',
          overrideAccess: true,
          data: {
            variant: String(variantId),
            product: productId,
            changeQuantity: 0,
            previousStock: Number(variant.stock ?? 0),
            newStock: Number(variant.stock ?? 0),
            reason: 'reservation_release',
            referenceId: String(resDoc.reservationKey ?? ''),
            note: `Released expired hold of ${qty} unit(s)`,
          },
        })
      }
      releasedCount += 1
    } catch {
      // Continue releasing remaining stale holds
    }
  }

  for (const orderId of expiredOrderIds) {
    try {
      const orderDoc = (await payload.findByID({
        collection: 'orders',
        id: orderId,
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
      const st = String(orderDoc.status ?? '')
      if (st === 'pending_payment' || st === 'payment_failed') {
        if (st === 'pending_payment') {
          await payload.update({
            collection: 'orders',
            id: orderId,
            overrideAccess: true,
            data: { status: 'payment_failed', paymentStatus: 'failed' },
          })
        }
        await restoreOrderCredits(orderId, 'Checkout reservation expired')
      }
    } catch {
      // Non-fatal
    }
  }

  return releasedCount
}

let lastReservationCleanupAt = 0
let inFlightReservationCleanup: Promise<number> | null = null

/** Coalesces & throttles expired-reservation scans so interactive cart requests avoid full-table polls. */
export async function releaseExpiredReservationsThrottled(ttlMs = 30_000): Promise<number> {
  if (process.env.NODE_ENV === 'test') {
    return releaseExpiredReservations()
  }
  const now = Date.now()
  if (now - lastReservationCleanupAt < ttlMs) {
    return 0
  }
  if (inFlightReservationCleanup) {
    return inFlightReservationCleanup
  }
  inFlightReservationCleanup = releaseExpiredReservations()
    .then((count) => {
      lastReservationCleanupAt = Date.now()
      return count
    })
    .finally(() => {
      inFlightReservationCleanup = null
    })
  return inFlightReservationCleanup
}

async function loadVariantsByIds(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  variantIds: string[],
): Promise<Map<string, Record<string, unknown>>> {
  const uniqueIds = Array.from(new Set(variantIds.filter(Boolean)))
  const variantMap = new Map<string, Record<string, unknown>>()
  if (uniqueIds.length === 0) return variantMap

  if (uniqueIds.length === 1) {
    const doc = (await payload
      .findByID({
        collection: 'product-variants',
        id: uniqueIds[0],
        overrideAccess: true,
        depth: 0,
      })
      .catch(() => null)) as Record<string, unknown> | null
    if (doc) variantMap.set(String(doc.id ?? uniqueIds[0]), doc)
    return variantMap
  }

  const variantsRes = await payload.find({
    collection: 'product-variants',
    overrideAccess: true,
    depth: 0,
    limit: uniqueIds.length,
    where: { id: { in: uniqueIds } },
  })
  for (const doc of variantsRes.docs as unknown as Array<Record<string, unknown>>) {
    variantMap.set(String(doc.id), doc)
  }

  const missingIds = uniqueIds.filter((id) => !variantMap.has(id))
  if (missingIds.length > 0) {
    const fallbackDocs = await Promise.all(
      missingIds.map((id) =>
        payload
          .findByID({
            collection: 'product-variants',
            id,
            overrideAccess: true,
            depth: 0,
          })
          .catch(() => null),
      ),
    )
    for (let idx = 0; idx < missingIds.length; idx += 1) {
      const doc = fallbackDocs[idx] as Record<string, unknown> | null
      if (doc) variantMap.set(String(doc.id ?? missingIds[idx]), doc)
    }
  }

  return variantMap
}

export async function reserveStockForOrder(params: {
  orderId?: string
  orderNumber: string
  cartId?: string
  items: Array<{ variantId: string; productId: string; quantity: number; sku: string }>
  ttlMinutes: number
  skipExpiredCleanup?: boolean
}): Promise<{ ok: true; reservationIds: string[] } | { ok: false; message: string }> {
  if (!params.skipExpiredCleanup) {
    await releaseExpiredReservationsThrottled()
  }
  const payload = await getPayloadClient()
  const sqlClient = getRawSqlClient(payload)
  const expiresAt = new Date(Date.now() + params.ttlMinutes * 60 * 1000).toISOString()
  const created: Array<{ reservationId: string; variantId: string; productId: string; quantity: number }> = []
  const touchedProductIds = new Set<string>()

  const variantMap = await loadVariantsByIds(
    payload,
    params.items.map((i) => i.variantId),
  )

  for (const item of params.items) {
    const variant = variantMap.get(item.variantId) ?? null

    if (!variant || variant.isActive === false) {
      await rollbackReservations(created)
      return { ok: false, message: `SKU ${item.sku} is no longer available.` }
    }

    const stock = Number(variant.stock ?? 0)
    const reserved = Number(variant.reservedStock ?? 0)
    const available = computeAvailableStock(stock, reserved)

    if (sqlClient) {
      const updateRes = await sqlClient.execute({
        sql: `UPDATE product_variants
              SET reserved_stock = COALESCE(reserved_stock, 0) + ?, updated_at = ?
              WHERE id = ? AND is_active = TRUE AND (COALESCE(stock, 0) - COALESCE(reserved_stock, 0)) >= ?`,
        args: [item.quantity, new Date().toISOString(), item.variantId, item.quantity],
      })
      if ((updateRes.rowsAffected ?? 0) !== 1) {
        await rollbackReservations(created)
        const latest = (await payload.findByID({
          collection: 'product-variants',
          id: item.variantId,
          overrideAccess: true,
          depth: 0,
        })) as unknown as Record<string, unknown> | null
        const latestAvailable = latest
          ? computeAvailableStock(Number(latest.stock ?? 0), Number(latest.reservedStock ?? 0))
          : 0
        return {
          ok: false,
          message: `Insufficient stock for ${item.sku}. Only ${latestAvailable} unit(s) available right now.`,
        }
      }
      if (item.productId) touchedProductIds.add(item.productId)
    } else {
      if (available < item.quantity) {
        await rollbackReservations(created)
        return {
          ok: false,
          message: `Insufficient stock for ${item.sku}. Only ${available} unit(s) available right now.`,
        }
      }
      await payload.update({
        collection: 'product-variants',
        id: item.variantId,
        overrideAccess: true,
        depth: 0,
        data: {
          reservedStock: reserved + item.quantity,
        },
      })
      // Keep local variant map accurate if duplicate variants appear in items
      variant.reservedStock = reserved + item.quantity
    }

    const reservationKey = `res_${params.orderNumber}_${item.sku}_${crypto.randomBytes(4).toString('hex')}`
    const [resDoc] = await Promise.all([
      payload.create({
        collection: 'stock-reservations',
        overrideAccess: true,
        depth: 0,
        data: {
          reservationKey,
          variant: item.variantId,
          ...(params.cartId ? { cart: params.cartId } : {}),
          ...(params.orderId ? { order: params.orderId } : {}),
          quantity: item.quantity,
          status: 'active',
          expiresAt,
        },
      }),
      payload.create({
        collection: 'inventory-movements',
        overrideAccess: true,
        depth: 0,
        data: {
          variant: item.variantId,
          product: item.productId,
          changeQuantity: 0,
          previousStock: stock,
          newStock: stock,
          reason: 'checkout_reservation',
          referenceId: params.orderNumber,
          note: `Reserved ${item.quantity} unit(s) for ${params.ttlMinutes}m checkout hold`,
        },
      }),
    ])

    created.push({
      reservationId: String(resDoc.id),
      variantId: item.variantId,
      productId: item.productId,
      quantity: item.quantity,
    })
  }

  if (touchedProductIds.size > 0) {
    const productIdsToSync = Array.from(touchedProductIds)
    await runInBackground(() =>
      Promise.all(productIdsToSync.map((pid) => syncProductStockAfterRawSql(payload, pid))),
    )
  }

  return { ok: true, reservationIds: created.map((c) => c.reservationId) }
}

async function rollbackReservations(
  created: Array<{ reservationId: string; variantId: string; productId: string; quantity: number }>,
) {
  const payload = await getPayloadClient()
  const sqlClient = getRawSqlClient(payload)
  for (const item of created) {
    try {
      const claimed = await claimReservationAtomically(payload, item.reservationId, 'released')
      if (!claimed) continue

      if (sqlClient) {
        await sqlClient.execute({
          sql: `UPDATE product_variants SET reserved_stock = GREATEST(0, COALESCE(reserved_stock, 0) - ?), updated_at = ? WHERE id = ?`,
          args: [item.quantity, new Date().toISOString(), item.variantId],
        })
        await syncProductStockAfterRawSql(payload, item.productId)
      } else {
        const v = (await payload.findByID({
          collection: 'product-variants',
          id: item.variantId,
          overrideAccess: true,
          depth: 0,
        })) as unknown as Record<string, unknown>
        await payload.update({
          collection: 'product-variants',
          id: item.variantId,
          overrideAccess: true,
          data: { reservedStock: Math.max(0, Number(v.reservedStock ?? 0) - item.quantity) },
        })
      }
    } catch {
      // Best-effort rollback
    }
  }
}

export async function releaseReservationIds(reservationIds: string[]) {
  const payload = await getPayloadClient()
  const items: Array<{ reservationId: string; variantId: string; productId: string; quantity: number }> = []
  for (const reservationId of reservationIds) {
    try {
      const resDoc = (await payload.findByID({
        collection: 'stock-reservations',
        id: reservationId,
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
      const variantId = String(extractRelationId(resDoc.variant) ?? '')
      const qty = Number(resDoc.quantity ?? 0)
      if (!variantId || qty <= 0) continue
      const v = (await payload.findByID({
        collection: 'product-variants',
        id: variantId,
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
      const productId = String(extractRelationId(v.product) ?? '')
      items.push({ reservationId, variantId, productId, quantity: qty })
    } catch {
      // Ignore missing reservation
    }
  }
  await rollbackReservations(items)
}

export async function linkReservationsToOrder(reservationIds: string[], orderId: string) {
  if (reservationIds.length === 0) return
  const payload = await getPayloadClient()
  await Promise.all(
    reservationIds.map((id) =>
      payload.update({
        collection: 'stock-reservations',
        id,
        overrideAccess: true,
        depth: 0,
        data: { order: orderId },
      }),
    ),
  )
}

export async function commitOrderReservations(
  orderId: string,
  orderNumber: string,
  preloadedActiveReservations?: Array<Record<string, unknown>>,
) {
  const payload = await getPayloadClient()
  const sqlClient = getRawSqlClient(payload)
  const activeDocs =
    preloadedActiveReservations ??
    ((
      await payload.find({
        collection: 'stock-reservations',
        overrideAccess: true,
        depth: 0,
        limit: 100,
        where: {
          and: [
            { order: { equals: orderId } },
            { status: { equals: 'active' } },
          ],
        },
      })
    ).docs as unknown as Array<Record<string, unknown>>)

  if (activeDocs.length === 0) return

  const variantMap = await loadVariantsByIds(
    payload,
    activeDocs.map((d) => String(extractRelationId(d.variant) ?? '')),
  )

  const touchedProductIds = new Set<string>()
  const nowIso = new Date().toISOString()

  await Promise.all(
    activeDocs.map(async (resDoc) => {
      const reservationId = String(resDoc.id)
      const variantId = String(extractRelationId(resDoc.variant) ?? '')
      const qty = Number(resDoc.quantity ?? 0)
      if (!variantId || qty <= 0) return

      const claimed = await claimReservationAtomically(payload, reservationId, 'committed')
      if (!claimed) return

      const v = variantMap.get(variantId)
      if (!v) return

      const prevStock = Number(v.stock ?? 0)
      const prevReserved = Number(v.reservedStock ?? 0)
      const nextStock = Math.max(0, prevStock - qty)
      const nextReserved = Math.max(0, prevReserved - qty)
      const productId = String(extractRelationId(v.product) ?? '')

      const stockPromise = sqlClient
        ? sqlClient
            .execute({
              sql: `UPDATE product_variants
                    SET stock = GREATEST(0, COALESCE(stock, 0) - ?),
                        reserved_stock = GREATEST(0, COALESCE(reserved_stock, 0) - ?),
                        updated_at = ?
                    WHERE id = ?`,
              args: [qty, qty, nowIso, variantId],
            })
            .then(() => {
              if (productId) touchedProductIds.add(productId)
            })
        : payload.update({
            collection: 'product-variants',
            id: variantId,
            overrideAccess: true,
            depth: 0,
            data: {
              stock: nextStock,
              reservedStock: nextReserved,
            },
          })

      const movementPromise = payload.create({
        collection: 'inventory-movements',
        overrideAccess: true,
        depth: 0,
        data: {
          variant: variantId,
          product: productId,
          changeQuantity: -qty,
          previousStock: prevStock,
          newStock: nextStock,
          reason: 'order_paid',
          referenceId: orderNumber,
          note: `Committed ${qty} unit(s) for confirmed order ${orderNumber}`,
        },
      })

      await Promise.all([stockPromise, movementPromise])
    }),
  )

  if (touchedProductIds.size > 0) {
    const productIdsToSync = Array.from(touchedProductIds)
    await runInBackground(() =>
      Promise.all(productIdsToSync.map((pid) => syncProductStockAfterRawSql(payload, pid))),
    )
  }
}

export async function releaseOrderReservations(orderId: string, orderNumber: string, note: string) {
  const payload = await getPayloadClient()
  const sqlClient = getRawSqlClient(payload)
  const active = await payload.find({
    collection: 'stock-reservations',
    overrideAccess: true,
    depth: 0,
    limit: 100,
    where: {
      and: [
        { order: { equals: orderId } },
        { status: { equals: 'active' } },
      ],
    },
  })

  for (const resDoc of active.docs as unknown as Array<Record<string, unknown>>) {
    const reservationId = String(resDoc.id)
    const variantId = String(extractRelationId(resDoc.variant) ?? '')
    const qty = Number(resDoc.quantity ?? 0)
    if (!variantId || qty <= 0) continue

    const claimed = await claimReservationAtomically(payload, reservationId, 'released')
    if (!claimed) continue

    const v = (await payload.findByID({
      collection: 'product-variants',
      id: variantId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>
    const productId = String(extractRelationId(v.product) ?? '')

    if (sqlClient) {
      await sqlClient.execute({
        sql: `UPDATE product_variants SET reserved_stock = GREATEST(0, COALESCE(reserved_stock, 0) - ?), updated_at = ? WHERE id = ?`,
        args: [qty, new Date().toISOString(), variantId],
      })
      await syncProductStockAfterRawSql(payload, productId)
    } else {
      await payload.update({
        collection: 'product-variants',
        id: variantId,
        overrideAccess: true,
        data: {
          reservedStock: Math.max(0, Number(v.reservedStock ?? 0) - qty),
        },
      })
    }

    await payload.create({
      collection: 'inventory-movements',
      overrideAccess: true,
      data: {
        variant: variantId,
        product: productId,
        changeQuantity: 0,
        previousStock: Number(v.stock ?? 0),
        newStock: Number(v.stock ?? 0),
        reason: 'reservation_release',
        referenceId: orderNumber,
        note,
      },
    })
  }
}

export async function restockOrderItems(params: {
  orderNumber: string
  items: Array<{ variant?: unknown; product?: unknown; quantity?: number }>
  reason: 'order_cancelled' | 'refund_restock'
  actorId?: string | null
}) {
  const payload = await getPayloadClient()
  const sqlClient = getRawSqlClient(payload)
  for (const item of params.items) {
    const variantId = extractRelationId(item.variant)
    const qty = Number(item.quantity ?? 0)
    if (!variantId || qty <= 0) continue

    try {
      const v = (await payload.findByID({
        collection: 'product-variants',
        id: String(variantId),
        overrideAccess: true,
        depth: 0,
      })) as unknown as Record<string, unknown>
      const prev = Number(v.stock ?? 0)
      const next = prev + qty
      const productId = String(extractRelationId(v.product) ?? '')

      if (sqlClient) {
        await sqlClient.execute({
          sql: `UPDATE product_variants SET stock = COALESCE(stock, 0) + ?, updated_at = ? WHERE id = ?`,
          args: [qty, new Date().toISOString(), String(variantId)],
        })
        await syncProductStockAfterRawSql(payload, productId)
      } else {
        await payload.update({
          collection: 'product-variants',
          id: String(variantId),
          overrideAccess: true,
          data: { stock: next },
        })
      }

      await payload.create({
        collection: 'inventory-movements',
        overrideAccess: true,
        data: {
          variant: String(variantId),
          product: productId,
          changeQuantity: qty,
          previousStock: prev,
          newStock: next,
          reason: params.reason,
          referenceId: params.orderNumber,
          note: `Restored ${qty} unit(s) for ${params.orderNumber}`,
          ...(params.actorId ? { createdBy: params.actorId } : {}),
        },
      })
    } catch {
      // Variant may have been deleted
    }
  }
}

export class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InsufficientStockError'
  }
}

export async function adjustVariantStockAtomically(params: {
  variantId: string
  delta: number
  note: string
  actorId?: string | null
  reason?: 'manual_adjustment' | 'order_cancelled' | 'refund_restock'
}): Promise<{
  variant: Record<string, unknown>
  sku: string
  productId: string
  previousStock: number
  newStock: number
}> {
  if (!Number.isInteger(params.delta) || params.delta === 0) {
    throw new Error('Adjustment delta must be a non-zero integer.')
  }

  const payload = await getPayloadClient()
  const existing = (await payload.findByID({
    collection: 'product-variants',
    id: params.variantId,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const previousStock = Number(existing.stock ?? 0)
  const reservedStock = Number(existing.reservedStock ?? 0)
  const sku = String(existing.sku ?? params.variantId)
  const productId = String(extractRelationId(existing.product) ?? '')
  const sqlClient = getRawSqlClient(payload)

  let updatedDoc: Record<string, unknown>
  let newStock: number

  if (sqlClient) {
    const res = await sqlClient.execute({
      sql: `UPDATE product_variants
            SET stock = COALESCE(stock, 0) + ?, updated_at = ?
            WHERE id = ? AND (COALESCE(stock, 0) + ?) >= 0 AND (COALESCE(stock, 0) + ?) >= COALESCE(reserved_stock, 0)`,
      args: [params.delta, new Date().toISOString(), params.variantId, params.delta, params.delta],
    })
    if ((res.rowsAffected ?? 0) !== 1) {
      throw new InsufficientStockError(
        `Cannot adjust ${sku} by ${params.delta}: resulting stock would fall below reserved stock (${reservedStock}) or zero.`,
      )
    }
    updatedDoc = (await payload.findByID({
      collection: 'product-variants',
      id: params.variantId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>
    newStock = Number(updatedDoc.stock ?? 0)
    await syncProductStockAfterRawSql(payload, productId)
  } else {
    const candidateStock = previousStock + params.delta
    if (candidateStock < 0 || candidateStock < reservedStock) {
      throw new InsufficientStockError(
        `Cannot adjust ${sku} by ${params.delta}: resulting stock would fall below reserved stock (${reservedStock}) or zero.`,
      )
    }
    updatedDoc = (await payload.update({
      collection: 'product-variants',
      id: params.variantId,
      overrideAccess: true,
      data: { stock: candidateStock },
    })) as unknown as Record<string, unknown>
    newStock = Number(updatedDoc.stock ?? candidateStock)
  }

  await payload.create({
    collection: 'inventory-movements',
    overrideAccess: true,
    data: {
      variant: params.variantId,
      product: productId,
      changeQuantity: newStock - previousStock,
      previousStock,
      newStock,
      reason: params.reason ?? 'manual_adjustment',
      referenceId: `ADJ-${Date.now().toString().slice(-6)}`,
      note: params.note,
      ...(params.actorId ? { createdBy: params.actorId } : {}),
    },
  })

  return {
    variant: updatedDoc,
    sku,
    productId,
    previousStock,
    newStock,
  }
}
