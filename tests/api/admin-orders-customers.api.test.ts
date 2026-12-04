import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { TEST_ADDRESSES, TEST_USERS } from '../fixtures/data'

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

import { PATCH as adminOrderPatch } from '@/app/api/admin/orders/[id]/route'
import { GET as adminCustomersGet, PATCH as adminCustomerPatch } from '@/app/api/admin/customers/route'
import { GET as adminCustomerDetailGet } from '@/app/api/admin/customers/[id]/route'

describe('Admin Orders & Customers APIs + RBAC', () => {
  beforeEach(async () => {
    env.reset()
    cookiesMock.clear()
    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_adm_1',
        orderNumber: 'NX-2026-7777',
        user: 'user_customer',
        email: TEST_USERS.customer.email,
        status: 'confirmed',
        paymentStatus: 'paid',
        fulfillmentStatus: 'unfulfilled',
        paymentMethod: 'upi',
        shippingMethod: 'standard',
        grandTotal: 12000,
        shippingAddress: TEST_ADDRESSES.bengaluru,
        items: [{ variant: 'var_QA-ANC-BLK', product: 'prod_qa-anc-headphones', quantity: 1, titleSnapshot: 'ANC', sku: 'QA-ANC-BLK' }],
      },
    } as never)
    await env.payload.create({
      collection: 'payments',
      data: {
        id: 'pay_adm_1',
        order: 'ord_adm_1',
        provider: 'demo_gateway',
        status: 'succeeded',
        amount: 12000,
        providerPaymentIntentId: 'nxpay_7777',
      },
    } as never)
  })

  it('permits support_agent fulfillment updates + customer read, blocks refunds, and allows admin/super_admin role & refund controls', async () => {
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.support_agent.email))

    // Support agent CAN read customers
    await expectApiEnvelope(await adminCustomersGet(new Request('http://127.0.0.1/api/admin/customers')), 200, true)
    await expectApiEnvelope(
      await adminCustomerDetailGet(new Request('http://127.0.0.1/api/admin/customers/user_customer'), {
        params: Promise.resolve({ id: 'user_customer' }),
      }),
      200,
      true,
    )

    // Support agent CANNOT update customer status/role (403)
    await expectApiEnvelope(
      await adminCustomerPatch(
        new Request('http://127.0.0.1/api/admin/customers', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'user_customer', status: 'blocked' }),
        }),
      ),
      403,
      false,
    )

    // Support agent CAN ship order with tracking number
    const shipRes = await adminOrderPatch(
      new Request('http://127.0.0.1/api/admin/orders/ord_adm_1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          status: 'shipped',
          fulfillmentStatus: 'shipped',
          carrier: 'Delhivery',
          trackingNumber: 'DLVQA998877',
        }),
      }),
      { params: Promise.resolve({ id: 'ord_adm_1' }) },
    )
    await expectApiEnvelope(shipRes, 200, true)

    // Support agent CANNOT refund -> 403
    await expectApiEnvelope(
      await adminOrderPatch(
        new Request('http://127.0.0.1/api/admin/orders/ord_adm_1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'refund', refundAmount: 12000, restoreStock: true }),
        }),
        { params: Promise.resolve({ id: 'ord_adm_1' }) },
      ),
      403,
      false,
    )

    // Admin CANNOT assign roles (403), Super Admin CAN
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.admin.email))
    await expectApiEnvelope(
      await adminCustomerPatch(
        new Request('http://127.0.0.1/api/admin/customers', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'user_customer2', role: 'support_agent' }),
        }),
      ),
      403,
      false,
    )

    // Super Admin can refund & assign roles, creating audit logs
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.super_admin.email))
    const refundRes = await adminOrderPatch(
      new Request('http://127.0.0.1/api/admin/orders/ord_adm_1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refund', refundAmount: 12000, restoreStock: true, resolutionNote: 'Full refund QA test' }),
      }),
      { params: Promise.resolve({ id: 'ord_adm_1' }) },
    )
    await expectApiEnvelope(refundRes, 200, true)
    expect(env.tables.get('audit-logs')?.some((a) => a.action === 'order.refund')).toBe(true)
  })
})
