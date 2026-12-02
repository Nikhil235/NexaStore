import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { adminInventoryAdjustSchema } from '@/lib/validation/schemas'
import {
  InsufficientStockError,
  adjustVariantStockAtomically,
  computeAvailableStock,
  releaseExpiredReservations,
} from '@/lib/commerce/inventory'
import { notifyBackInStockSubscribers } from '@/lib/commerce/lifecycle'
import { writeAuditLog } from '@/lib/commerce/audit'

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'inventory:read')) {
    return apiError('FORBIDDEN', 'Inventory permissions required.', 403)
  }

  await releaseExpiredReservations()

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim().toLowerCase() ?? ''
  const filter = searchParams.get('filter') ?? 'all'
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') ?? 50) || 50))

  const payload = await getPayloadClient()
  const [varRes, moveRes, resvRes] = await Promise.all([
    payload.find({
      collection: 'product-variants',
      overrideAccess: true,
      depth: 1,
      limit: 500,
      sort: 'stock',
    }),
    payload.find({
      collection: 'inventory-movements',
      overrideAccess: true,
      depth: 1,
      limit: 100,
      sort: '-createdAt',
    }),
    payload.find({
      collection: 'stock-reservations',
      overrideAccess: true,
      depth: 1,
      limit: 100,
      sort: 'expiresAt',
      where: { status: { equals: 'active' } },
    }),
  ])

  let variants = (varRes.docs as unknown as Array<Record<string, unknown>>).map((v) => {
    const prod = v.product && typeof v.product === 'object' ? (v.product as Record<string, unknown>) : null
    const stock = Number(v.stock ?? 0)
    const reservedStock = Number(v.reservedStock ?? 0)
    const availableStock = computeAvailableStock(stock, reservedStock)
    const lowStockThreshold = Number(v.lowStockThreshold ?? 5)
    return {
      id: String(v.id),
      sku: String(v.sku ?? ''),
      title: String(v.title ?? ''),
      productTitle: String(prod?.title ?? ''),
      price: Number(v.price ?? 0),
      stock,
      reservedStock,
      availableStock,
      lowStockThreshold,
      isActive: v.isActive !== false,
    }
  })

  if (q) {
    variants = variants.filter(
      (v) =>
        v.sku.toLowerCase().includes(q) ||
        v.title.toLowerCase().includes(q) ||
        v.productTitle.toLowerCase().includes(q),
    )
  }

  if (filter === 'low') {
    variants = variants.filter((v) => v.availableStock > 0 && v.availableStock <= v.lowStockThreshold)
  } else if (filter === 'out') {
    variants = variants.filter((v) => v.availableStock <= 0)
  }

  const totalDocs = variants.length
  const totalPages = Math.max(1, Math.ceil(totalDocs / limit))
  const safePage = Math.min(page, totalPages)
  const pagedVariants = variants.slice((safePage - 1) * limit, safePage * limit)

  const reservations = (resvRes.docs as unknown as Array<Record<string, unknown>>).map((r) => {
    const variant =
      r.variant && typeof r.variant === 'object' ? (r.variant as Record<string, unknown>) : null
    const order =
      r.order && typeof r.order === 'object' ? (r.order as Record<string, unknown>) : null
    return {
      id: String(r.id),
      reservationKey: String(r.reservationKey ?? ''),
      variantSku: String(variant?.sku ?? ''),
      variantTitle: String(variant?.title ?? ''),
      orderNumber: String(order?.orderNumber ?? ''),
      quantity: Number(r.quantity ?? 0),
      status: String(r.status ?? 'active'),
      expiresAt: String(r.expiresAt ?? ''),
    }
  })

  const movements = (moveRes.docs as unknown as Array<Record<string, unknown>>).map((m) => {
    const variant =
      m.variant && typeof m.variant === 'object' ? (m.variant as Record<string, unknown>) : null
    const prod =
      m.product && typeof m.product === 'object' ? (m.product as Record<string, unknown>) : null
    return {
      id: String(m.id),
      sku: String(variant?.sku ?? ''),
      productTitle: String(prod?.title ?? variant?.title ?? ''),
      changeQuantity: Number(m.changeQuantity ?? 0),
      previousStock: Number(m.previousStock ?? 0),
      newStock: Number(m.newStock ?? 0),
      reason: String(m.reason ?? ''),
      referenceId: String(m.referenceId ?? ''),
      note: String(m.note ?? ''),
      createdAt: String(m.createdAt ?? ''),
    }
  })

  return apiOk(
    { variants: pagedVariants, reservations, movements },
    {
      page: safePage,
      limit,
      total: totalDocs,
      totalDocs,
      totalPages,
    },
  )
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'inventory:write')) {
    return apiError('FORBIDDEN', 'Inventory write permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = adminInventoryAdjustSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid inventory adjustment.',
      422,
      formatZodError(validation.error),
    )
  }

  try {
    const result = await adjustVariantStockAtomically({
      variantId: validation.data.variantId,
      delta: validation.data.delta,
      note: validation.data.note,
      actorId: user.id,
      reason: 'manual_adjustment',
    })

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'inventory.adjust',
      entityType: 'product-variants',
      entityId: result.sku,
      summary: `Adjusted ${result.sku} stock from ${result.previousStock} to ${result.newStock} (${validation.data.note})`,
      before: { stock: result.previousStock },
      after: { stock: result.newStock, delta: validation.data.delta, note: validation.data.note },
    })

    if (validation.data.delta > 0 && result.newStock > 0) {
      await notifyBackInStockSubscribers({ variantId: validation.data.variantId })
    }

    return apiOk({
      variant: result.variant,
      previousStock: result.previousStock,
      newStock: result.newStock,
    })
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return apiError('INSUFFICIENT_STOCK', err.message, 409)
    }
    return apiError(
      'NOT_FOUND',
      err instanceof Error ? err.message : 'Unable to adjust inventory.',
      404,
    )
  }
}
