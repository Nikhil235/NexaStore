import { describe, expect, it, vi } from 'vitest'
import { buildAnalyticsPayload } from '../analytics'

function createMockSqlPayload() {
  const execute = vi.fn(async ({ sql }: { sql: string }) => {
    if (sql.includes('AS total_orders')) {
      return {
        rows: [
          {
            total_orders: 310,
            valid_orders: 280,
            total_revenue: 1400000,
            paid_or_cod_orders: 279,
          },
        ],
      }
    }
    if (sql.includes('AS total_customers')) {
      return { rows: [{ total_customers: 245 }] }
    }
    if (sql.includes('AS pending_reviews')) {
      return { rows: [{ pending_reviews: 4 }] }
    }
    if (sql.includes('GROUP BY status')) {
      return {
        rows: [
          { status: 'confirmed', count: 180, revenue: 900000 },
          { status: 'delivered', count: 100, revenue: 500000 },
          { status: 'cancelled', count: 30, revenue: 95000 },
        ],
      }
    }
    if (sql.includes('GROUP BY UPPER')) {
      return {
        rows: [
          { method: 'RAZORPAY', count: 210, revenue: 1120000 },
          { method: 'COD', count: 70, revenue: 280000 },
        ],
      }
    }
    if (sql.includes('FROM orders_items')) {
      return {
        rows: [{ title: 'Studio Monitor DAC', units: 120, revenue: 720000 }],
      }
    }
    if (sql.includes('AS day')) {
      const todayKey = new Date().toISOString().slice(0, 10)
      return {
        rows: [{ day: todayKey, orders: 12, revenue: 64000 }],
      }
    }
    if (sql.includes('AS low_stock_count')) {
      return { rows: [{ low_stock_count: 3 }] }
    }
    if (sql.includes('FROM product_variants pv')) {
      return {
        rows: [
          {
            id: 'v-1',
            sku: 'NX-LOW-01',
            variant_title: 'Matte Black',
            product_title: 'Desk Lamp',
            stock: 4,
            reserved_stock: 2,
            low_stock_threshold: 5,
          },
        ],
      }
    }
    return { rows: [] }
  })

  return {
    payload: {
      find: vi.fn(async () => ({
        docs: [
          {
            id: 'ord-1',
            orderNumber: 'NX-2026-000310',
            email: 'buyer@example.in',
            status: 'confirmed',
            paymentStatus: 'paid',
            paymentMethod: 'upi',
            fulfillmentStatus: 'packed',
            grandTotal: 4999,
            placedAt: new Date().toISOString(),
          },
        ],
        totalDocs: 310,
      })),
      db: { client: { execute } },
    } as never,
    execute,
  }
}

describe('Dashboard SQL analytics aggregation', () => {
  it('computes KPIs across >200 orders via SQL aggregation without record caps', async () => {
    const { payload, execute } = createMockSqlPayload()
    const result = await buildAnalyticsPayload(payload, true)

    expect(execute).toHaveBeenCalledTimes(9)
    expect(result.canViewFinancials).toBe(true)
    expect(result.kpis.totalOrders).toBe(310)
    expect(result.kpis.totalRevenue).toBe(1400000)
    expect(result.kpis.averageOrderValue).toBe(5000)
    expect(result.kpis.conversionRate).toBe(90)
    expect(result.kpis.totalCustomers).toBe(245)
    expect(result.kpis.pendingReviewsCount).toBe(4)
    expect(result.kpis.lowStockCount).toBe(3)
    expect(result.revenueTrend).toHaveLength(14)
    expect(result.revenueTrend[13]?.revenue).toBe(64000)
    expect(result.lowStock[0]?.availableStock).toBe(2)
    expect(result.recentOrders[0]?.grandTotal).toBe(4999)
  })

  it('redacts financial KPIs and charts when canViewFinancials is false (support_agent)', async () => {
    const { payload } = createMockSqlPayload()
    const result = await buildAnalyticsPayload(payload, false)

    expect(result.canViewFinancials).toBe(false)
    expect(result.kpis.totalRevenue).toBeNull()
    expect(result.kpis.averageOrderValue).toBeNull()
    expect(result.kpis.totalOrders).toBe(310)
    expect(result.revenueTrend).toEqual([])
    expect(result.paymentMix).toEqual([])
    expect(result.topProducts).toEqual([])
    expect(result.recentOrders[0]?.grandTotal).toBeNull()
    expect(result.statusBreakdown[0]?.revenue).toBeNull()
  })
})
