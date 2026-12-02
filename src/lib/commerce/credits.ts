import 'server-only'
import { extractRelationId } from '@/access/roles'
import { getPayloadClient } from '@/lib/payload'
import { getRawSqlClient } from '@/lib/commerce/sql-client'

export async function restoreOrderCredits(
  orderId: string,
  _reason?: string,
): Promise<{
  restored: boolean
  giftCardRestored: number
  storeCreditRestored: number
}> {
  const payload = await getPayloadClient()
  let order: Record<string, unknown> | null = null
  try {
    order = (await payload.findByID({
      collection: 'orders',
      id: orderId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>
  } catch {
    return { restored: false, giftCardRestored: 0, storeCreditRestored: 0 }
  }

  const giftCardApplied = Math.max(0, Number(order.giftCardApplied ?? 0))
  const storeCreditApplied = Math.max(0, Number(order.storeCreditApplied ?? 0))
  if (giftCardApplied <= 0 && storeCreditApplied <= 0) {
    return { restored: false, giftCardRestored: 0, storeCreditRestored: 0 }
  }

  const sqlClient = getRawSqlClient(payload)
  const nowIso = new Date().toISOString()

  if (sqlClient) {
    const claim = await sqlClient.execute({
      sql: `UPDATE orders SET credits_restored = TRUE, updated_at = ? WHERE id = ? AND COALESCE(credits_restored, FALSE) = FALSE`,
      args: [nowIso, orderId],
    })
    if ((claim.rowsAffected ?? 0) !== 1) {
      return { restored: false, giftCardRestored: 0, storeCreditRestored: 0 }
    }
  } else {
    if (order.creditsRestored) {
      return { restored: false, giftCardRestored: 0, storeCreditRestored: 0 }
    }
    await payload.update({
      collection: 'orders',
      id: orderId,
      overrideAccess: true,
      data: { creditsRestored: true },
    })
  }

  if (giftCardApplied > 0 && typeof order.giftCardCode === 'string' && order.giftCardCode.trim()) {
    const cleanCode = order.giftCardCode.trim().toUpperCase()
    const gcRes = await payload.find({
      collection: 'gift-cards',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { code: { equals: cleanCode } },
    })
    const gcDoc = gcRes.docs[0] as unknown as Record<string, unknown> | undefined
    if (gcDoc) {
      if (sqlClient) {
        await sqlClient.execute({
          sql: `UPDATE gift_cards SET current_balance = COALESCE(current_balance, 0) + ?, updated_at = ? WHERE id = ?`,
          args: [giftCardApplied, nowIso, String(gcDoc.id)],
        })
      } else {
        await payload.update({
          collection: 'gift-cards',
          id: String(gcDoc.id),
          overrideAccess: true,
          data: {
            currentBalance: Math.max(0, Number(gcDoc.currentBalance ?? 0)) + giftCardApplied,
          },
        })
      }
    }
  }

  if (storeCreditApplied > 0) {
    const userId = extractRelationId(order.user)
    if (userId) {
      if (sqlClient) {
        await sqlClient.execute({
          sql: `UPDATE users SET store_credit_balance = COALESCE(store_credit_balance, 0) + ?, updated_at = ? WHERE id = ?`,
          args: [storeCreditApplied, nowIso, String(userId)],
        })
      } else {
        const uDoc = (await payload.findByID({
          collection: 'users',
          id: String(userId),
          overrideAccess: true,
          depth: 0,
        })) as unknown as Record<string, unknown>
        await payload.update({
          collection: 'users',
          id: String(userId),
          overrideAccess: true,
          data: {
            storeCreditBalance:
              Math.max(0, Number(uDoc.storeCreditBalance ?? 0)) + storeCreditApplied,
          },
        })
      }
    }
  }

  return {
    restored: true,
    giftCardRestored: giftCardApplied,
    storeCreditRestored: storeCreditApplied,
  }
}
