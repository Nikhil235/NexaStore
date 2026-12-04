import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { TEST_USERS } from '../fixtures/data'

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

import { GET as adminProductsGet, POST as adminProductsPost } from '@/app/api/admin/products/route'
import { POST as adminInventoryPost } from '@/app/api/admin/inventory/route'
import { GET as adminAnalyticsGet } from '@/app/api/admin/analytics/route'

describe('Admin Catalog, Inventory & Analytics APIs + RBAC', () => {
  beforeEach(() => {
    env.reset()
    cookiesMock.clear()
  })

  it('enforces RBAC permissions on products, inventory & analytics across roles', async () => {
    // Customer -> 403
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))
    await expectApiEnvelope(await adminProductsGet(new Request('http://127.0.0.1/api/admin/products')), 403, false)
    await expectApiEnvelope(
      await adminInventoryPost(
        new Request('http://127.0.0.1/api/admin/inventory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ variantId: 'var_QA-ANC-BLK', delta: 5, note: 'Attempted unauthorized stock bump' }),
        }),
      ),
      403,
      false,
    )

    // Support agent -> 403 on products/inventory, 200 on analytics with redacted financials
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.support_agent.email))
    await expectApiEnvelope(await adminProductsGet(new Request('http://127.0.0.1/api/admin/products')), 403, false)
    const supportAnalytics = await expectApiEnvelope(await adminAnalyticsGet(), 200, true)
    expect((supportAnalytics.data as { canViewFinancials: boolean }).canViewFinancials).toBe(false)

    // Inventory Manager -> 200 on products create, inventory adjust & analytics, writes audit logs
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.inventory_manager.email))
    const createProd = await adminProductsPost(
      new Request('http://127.0.0.1/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Monolith Desk Cable Tray',
          category: 'cat_desk-workspace',
          shortDescription: 'Powder-coated steel under-desk cable management tray.',
          description: 'Mounts cleanly to standing desks with hidden magnetic cover.',
          sku: 'QA-TRAY-01',
          price: 1999,
          stock: 15,
        }),
      }),
    )
    await expectApiEnvelope(createProd, 201, true)
    expect(env.tables.get('audit-logs')?.some((a) => a.action === 'product.create')).toBe(true)

    const adjRes = await adminInventoryPost(
      new Request('http://127.0.0.1/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId: 'var_QA-GAN-140', delta: 5, note: 'Restocked warehouse bin A3' }),
      }),
    )
    const adjJson = await expectApiEnvelope(adjRes, 200, true, { allowCostPrice: true })
    expect((adjJson.data as { newStock: number }).newStock).toBe(25)
    expect(env.tables.get('audit-logs')?.some((a) => a.action === 'inventory.adjust')).toBe(true)

    await expectApiEnvelope(await adminAnalyticsGet(), 200, true)
  })
})
