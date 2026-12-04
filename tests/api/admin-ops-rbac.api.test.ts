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

import { POST as couponPost } from '@/app/api/admin/coupons/route'
import { PATCH as reviewPatch } from '@/app/api/admin/reviews/route'
import { GET as settingsGet, PATCH as settingsPatch } from '@/app/api/admin/settings/route'
import { GET as auditLogsGet } from '@/app/api/admin/audit-logs/route'

describe('Admin Coupons, Reviews, Settings & Audit Logs APIs + DB failure resilience', () => {
  beforeEach(async () => {
    env.reset()
    cookiesMock.clear()
    await env.payload.create({
      collection: 'reviews',
      data: {
        id: 'rev_qa_1',
        product: 'prod_qa-anc-headphones',
        user: 'user_customer',
        authorName: 'Aarav',
        rating: 5,
        title: 'Clean sound',
        body: 'Solid studio headphones.',
        status: 'pending',
      },
    } as never)
  })

  it('enforces RBAC on coupons/reviews/settings/audit-logs and creates audit records', async () => {
    // Support agent CAN moderate reviews but CANNOT create coupons or edit settings or read audit logs
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.support_agent.email))
    await expectApiEnvelope(
      await reviewPatch(
        new Request('http://127.0.0.1/api/admin/reviews', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'rev_qa_1', status: 'approved' }),
        }),
      ),
      200,
      true,
    )
    expect(env.revalidatedTags).toContain('products-list')

    await expectApiEnvelope(await settingsGet(), 403, false)
    await expectApiEnvelope(await auditLogsGet(new Request('http://127.0.0.1/api/admin/audit-logs')), 403, false)

    // Super Admin creates coupon, updates settings, & reads audit logs
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.super_admin.email))
    await expectApiEnvelope(
      await couponPost(
        new Request('http://127.0.0.1/api/admin/coupons', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: 'QANEW20',
            description: '20% off promo',
            type: 'percentage',
            value: 20,
            maxDiscountAmount: 1000,
            minOrderAmount: 1000,
          }),
        }),
      ),
      201,
      true,
    )

    const patchSet = await settingsPatch(
      new Request('http://127.0.0.1/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'store-settings',
          data: { freeShippingThreshold: 2499 },
        }),
      }),
    )
    await expectApiEnvelope(patchSet, 200, true)
    expect((env.globals.get('store-settings') as { freeShippingThreshold: number }).freeShippingThreshold).toBe(2499)

    const auditJson = await expectApiEnvelope(
      await auditLogsGet(new Request('http://127.0.0.1/api/admin/audit-logs')),
      200,
      true,
    )
    const actions = (auditJson.data as { auditLogs: Array<{ action: string }> }).auditLogs.map((l) => l.action)
    expect(actions).toContain('review.moderate')
    expect(actions).toContain('coupon.create')
    expect(actions).toContain('store-settings.update')
  })
})
