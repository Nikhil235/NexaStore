import 'server-only'
import { computeAvailableStock } from '@/lib/commerce/inventory'
import { getRawSqlClient } from '@/lib/commerce/sql-client'
import type { getPayloadClient } from '@/lib/payload'

type PayloadInstance = Awaited<ReturnType<typeof getPayloadClient>>

export interface AnalyticsPayload {
  canViewFinancials: boolean
  kpis: {
    totalRevenue: number | null
    totalOrders: number
    averageOrderValue: number | null
    conversionRate: number
    totalCustomers: number
    lowStockCount: number
    pendingReviewsCount: number
  }
  revenueTrend: Array<{ date: string; revenue: number; orders: number }>
  paymentMix: Array<{ method: string; count: number; revenue: number }>
  statusBreakdown: Array<{ status: string; count: number; revenue: number | null }>
  topProducts: Array<{ title: string; units: number; revenue: number }>
  lowStock: Array<{
    id: string
    sku: string
    variantTitle: string
    productTitle: string
    stock: number
    reservedStock: number
    availableStock: number
    lowStockThreshold: number
  }>
  recentOrders: Array<Record<string, unknown>>
}

function build14DaySkeleton(): Array<{ key: string; date: string }> {
  const buckets: Array<{ key: string; date: string }> = []
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000)
    buckets.push({
      key: d.toISOString().slice(0, 10),
      date: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    })
  }
  return buckets
}

export async function buildAnalyticsPayload(
  payload: PayloadInstance,
  canViewFinancials: boolean,
): Promise<AnalyticsPayload> {
  const sqlClient = getRawSqlClient(payload)
  const daySkeleton = build14DaySkeleton()
  const cutoffIso = `${daySkeleton[0]?.key ?? new Date().toISOString().slice(0, 10)}T00:00:00.000Z`

  const recentRes = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    sort: '-placedAt',
    limit: 8,
    depth: 0,
  })
  const recentOrders = (recentRes.docs as unknown as Array<Record<string, unknown>>).map((o) => ({
    id: String(o.id),
    orderNumber: String(o.orderNumber ?? ''),
    email: String(o.email ?? ''),
    status: String(o.status ?? 'pending_payment'),
    paymentStatus: String(o.paymentStatus ?? 'pending'),
    paymentMethod: String(o.paymentMethod ?? 'upi'),
    fulfillmentStatus: String(o.fulfillmentStatus ?? 'unfulfilled'),
    grandTotal: canViewFinancials ? Number(o.grandTotal ?? 0) : null,
    placedAt: String(o.placedAt ?? o.createdAt ?? ''),
  }))

  if (sqlClient) {
    const [
      kpiRes,
      custRes,
      reviewRes,
      statusRes,
      payMixRes,
      topProdRes,
      trendRes,
      lowStockCountRes,
      lowStockRes,
    ] = await Promise.all([
      sqlClient.execute({
        sql: `SELECT
                COUNT(*) AS total_orders,
                SUM(CASE WHEN status NOT IN ('cancelled','refunded','payment_failed') THEN 1 ELSE 0 END) AS valid_orders,
                COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refunded','payment_failed') THEN grand_total ELSE 0 END), 0) AS total_revenue,
                SUM(CASE WHEN payment_status IN ('paid','cod_pending','cod_collected') THEN 1 ELSE 0 END) AS paid_or_cod_orders
              FROM orders`,
      }),
      sqlClient.execute({
        sql: `SELECT COUNT(*) AS total_customers FROM users WHERE role = 'customer'`,
      }),
      sqlClient.execute({
        sql: `SELECT COUNT(*) AS pending_reviews FROM reviews WHERE status = 'pending'`,
      }),
      sqlClient.execute({
        sql: `SELECT status, COUNT(*) AS count, COALESCE(SUM(grand_total), 0) AS revenue
              FROM orders
              GROUP BY status
              ORDER BY count DESC`,
      }),
      sqlClient.execute({
        sql: `SELECT UPPER(COALESCE(CAST(payment_method AS TEXT), 'upi')) AS method,
                     COUNT(*) AS count,
                     COALESCE(SUM(grand_total), 0) AS revenue
              FROM orders
              WHERE status NOT IN ('cancelled','refunded','payment_failed')
              GROUP BY UPPER(COALESCE(CAST(payment_method AS TEXT), 'upi'))
              ORDER BY revenue DESC`,
      }),
      sqlClient.execute({
        sql: `SELECT oi.title_snapshot AS title,
                     COALESCE(SUM(oi.quantity), 0) AS units,
                     COALESCE(SUM(oi.line_total), 0) AS revenue
              FROM orders_items oi
              INNER JOIN orders o ON o.id = oi._parent_id
              WHERE o.status NOT IN ('cancelled','refunded','payment_failed')
              GROUP BY oi.title_snapshot
              ORDER BY revenue DESC
              LIMIT 8`,
      }),
      sqlClient.execute({
        sql: `SELECT TO_CHAR(COALESCE(placed_at, created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                     COUNT(*) AS orders,
                     COALESCE(SUM(grand_total), 0) AS revenue
              FROM orders
              WHERE status NOT IN ('cancelled','refunded','payment_failed')
                AND COALESCE(placed_at, created_at) >= ?
              GROUP BY TO_CHAR(COALESCE(placed_at, created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD')
              ORDER BY day ASC`,
        args: [cutoffIso],
      }),
      sqlClient.execute({
        sql: `SELECT COUNT(*) AS low_stock_count
              FROM product_variants
              WHERE is_active = TRUE
                AND GREATEST(0, COALESCE(stock, 0) - COALESCE(reserved_stock, 0)) <= COALESCE(low_stock_threshold, 5)`,
      }),
      sqlClient.execute({
        sql: `SELECT pv.id,
                     pv.sku,
                     pv.title AS variant_title,
                     COALESCE(p.title, '') AS product_title,
                     COALESCE(pv.stock, 0) AS stock,
                     COALESCE(pv.reserved_stock, 0) AS reserved_stock,
                     COALESCE(pv.low_stock_threshold, 5) AS low_stock_threshold
              FROM product_variants pv
              LEFT JOIN products p ON p.id = pv.product_id
              WHERE pv.is_active = TRUE
                AND GREATEST(0, COALESCE(pv.stock, 0) - COALESCE(pv.reserved_stock, 0)) <= COALESCE(pv.low_stock_threshold, 5)
              ORDER BY GREATEST(0, COALESCE(pv.stock, 0) - COALESCE(pv.reserved_stock, 0)) ASC
              LIMIT 50`,
      }),
    ])

    const kpiRow = kpiRes.rows?.[0] ?? {}
    const totalOrders = Number(kpiRow.total_orders ?? 0)
    const validOrders = Number(kpiRow.valid_orders ?? 0)
    const totalRevenue = Number(kpiRow.total_revenue ?? 0)
    const paidOrCodOrders = Number(kpiRow.paid_or_cod_orders ?? 0)
    const averageOrderValue = validOrders > 0 ? Math.round(totalRevenue / validOrders) : 0
    const conversionRate =
      totalOrders > 0 ? Math.round((paidOrCodOrders / totalOrders) * 1000) / 10 : 0

    const totalCustomers = Number(custRes.rows?.[0]?.total_customers ?? 0)
    const pendingReviewsCount = Number(reviewRes.rows?.[0]?.pending_reviews ?? 0)
    const lowStockCount = Number(lowStockCountRes.rows?.[0]?.low_stock_count ?? 0)

    const trendMap = new Map<string, { revenue: number; orders: number }>()
    for (const row of trendRes.rows ?? []) {
      const dayKey = String(row.day ?? '')
      if (!dayKey) continue
      trendMap.set(dayKey, {
        revenue: Number(row.revenue ?? 0),
        orders: Number(row.orders ?? 0),
      })
    }

    const revenueTrend = canViewFinancials
      ? daySkeleton.map((b) => {
          const hit = trendMap.get(b.key)
          return {
            date: b.date,
            revenue: hit?.revenue ?? 0,
            orders: hit?.orders ?? 0,
          }
        })
      : []

    const paymentMix = canViewFinancials
      ? (payMixRes.rows ?? []).map((r) => ({
          method: String(r.method ?? 'UPI'),
          count: Number(r.count ?? 0),
          revenue: Number(r.revenue ?? 0),
        }))
      : []

    const statusBreakdown = (statusRes.rows ?? []).map((r) => ({
      status: String(r.status ?? 'pending_payment'),
      count: Number(r.count ?? 0),
      revenue: canViewFinancials ? Number(r.revenue ?? 0) : null,
    }))

    const topProducts = canViewFinancials
      ? (topProdRes.rows ?? []).map((r) => ({
          title: String(r.title ?? 'Product'),
          units: Number(r.units ?? 0),
          revenue: Number(r.revenue ?? 0),
        }))
      : []

    const lowStock = (lowStockRes.rows ?? []).map((r) => {
      const stock = Number(r.stock ?? 0)
      const reservedStock = Number(r.reserved_stock ?? 0)
      return {
        id: String(r.id ?? ''),
        sku: String(r.sku ?? ''),
        variantTitle: String(r.variant_title ?? ''),
        productTitle: String(r.product_title ?? ''),
        stock,
        reservedStock,
        availableStock: computeAvailableStock(stock, reservedStock),
        lowStockThreshold: Number(r.low_stock_threshold ?? 5),
      }
    })

    return {
      canViewFinancials,
      kpis: {
        totalRevenue: canViewFinancials ? totalRevenue : null,
        totalOrders,
        averageOrderValue: canViewFinancials ? averageOrderValue : null,
        conversionRate,
        totalCustomers,
        lowStockCount,
        pendingReviewsCount,
      },
      revenueTrend,
      paymentMix,
      statusBreakdown,
      topProducts,
      lowStock,
      recentOrders,
    }
  }

  // Fallback for mocked Payload clients in unit tests
  const [ordersRes, variantsRes, usersRes, reviewsRes] = await Promise.all([
    payload.find({ collection: 'orders', overrideAccess: true, limit: 1000, sort: '-placedAt', depth: 0 }),
    payload.find({ collection: 'product-variants', overrideAccess: true, limit: 1000, depth: 1 }),
    payload.find({ collection: 'users', overrideAccess: true, limit: 1000, where: { role: { equals: 'customer' } }, depth: 0 }),
    payload.find({ collection: 'reviews', overrideAccess: true, limit: 100, where: { status: { equals: 'pending' } }, depth: 0 }),
  ])

  const orders = ordersRes.docs as unknown as Array<Record<string, unknown>>
  const validOrders = orders.filter(
    (o) => !['cancelled', 'refunded', 'payment_failed'].includes(String(o.status ?? '')),
  )
  const totalRevenue = validOrders.reduce((s, o) => s + Number(o.grandTotal ?? 0), 0)
  const totalOrders = ordersRes.totalDocs ?? orders.length
  const averageOrderValue = validOrders.length > 0 ? Math.round(totalRevenue / validOrders.length) : 0
  const paidOrCodOrders = orders.filter((o) =>
    ['paid', 'cod_pending', 'cod_collected'].includes(String(o.paymentStatus)),
  ).length
  const conversionRate = totalOrders > 0 ? Math.round((paidOrCodOrders / totalOrders) * 1000) / 10 : 0

  const statusMap = new Map<string, { status: string; count: number; revenue: number }>()
  for (const o of orders) {
    const st = String(o.status ?? 'pending_payment')
    const prev = statusMap.get(st) ?? { status: st, count: 0, revenue: 0 }
    prev.count += 1
    prev.revenue += Number(o.grandTotal ?? 0)
    statusMap.set(st, prev)
  }

  const paymentMixMap = new Map<string, { method: string; count: number; revenue: number }>()
  for (const o of validOrders) {
    const m = String(o.paymentMethod ?? 'upi').toUpperCase()
    const prev = paymentMixMap.get(m) ?? { method: m, count: 0, revenue: 0 }
    prev.count += 1
    prev.revenue += Number(o.grandTotal ?? 0)
    paymentMixMap.set(m, prev)
  }

  const topProdMap = new Map<string, { title: string; units: number; revenue: number }>()
  for (const o of validOrders) {
    const items = Array.isArray(o.items) ? (o.items as Array<Record<string, unknown>>) : []
    for (const item of items) {
      const title = String(item.titleSnapshot ?? 'Product')
      const prev = topProdMap.get(title) ?? { title, units: 0, revenue: 0 }
      prev.units += Number(item.quantity ?? 1)
      prev.revenue += Number(item.lineTotal ?? 0)
      topProdMap.set(title, prev)
    }
  }

  const lowStock = (variantsRes.docs as unknown as Array<Record<string, unknown>>)
    .filter((v) => v.isActive !== false)
    .map((v) => {
      const available = computeAvailableStock(Number(v.stock ?? 0), Number(v.reservedStock ?? 0))
      const prod = v.product && typeof v.product === 'object' ? (v.product as Record<string, unknown>) : null
      return {
        id: String(v.id),
        sku: String(v.sku ?? ''),
        variantTitle: String(v.title ?? ''),
        productTitle: String(prod?.title ?? ''),
        stock: Number(v.stock ?? 0),
        reservedStock: Number(v.reservedStock ?? 0),
        availableStock: available,
        lowStockThreshold: Number(v.lowStockThreshold ?? 5),
      }
    })
    .filter((v) => v.availableStock <= v.lowStockThreshold)
    .sort((a, b) => a.availableStock - b.availableStock)

  return {
    canViewFinancials,
    kpis: {
      totalRevenue: canViewFinancials ? totalRevenue : null,
      totalOrders,
      averageOrderValue: canViewFinancials ? averageOrderValue : null,
      conversionRate,
      totalCustomers: usersRes.totalDocs,
      lowStockCount: lowStock.length,
      pendingReviewsCount: reviewsRes.totalDocs,
    },
    revenueTrend: canViewFinancials
      ? daySkeleton.map((b) => {
          const dayOrders = validOrders.filter((o) => String(o.placedAt ?? '').slice(0, 10) === b.key)
          return {
            date: b.date,
            revenue: dayOrders.reduce((s, o) => s + Number(o.grandTotal ?? 0), 0),
            orders: dayOrders.length,
          }
        })
      : [],
    paymentMix: canViewFinancials ? Array.from(paymentMixMap.values()) : [],
    statusBreakdown: Array.from(statusMap.values()).map((s) => ({
      status: s.status,
      count: s.count,
      revenue: canViewFinancials ? s.revenue : null,
    })),
    topProducts: canViewFinancials
      ? Array.from(topProdMap.values())
          .sort((a, b) => b.revenue - a.revenue)
          .slice(0, 8)
      : [],
    lowStock: lowStock.slice(0, 50),
    recentOrders,
  }
}
