import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { TEST_USERS } from '../fixtures/data'
import { buildRazorpayWebhookEvent, QA_RAZORPAY_TEST_KEYS, signRazorpayWebhookBody } from '../fixtures/razorpay-payloads'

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

import { POST as paymentWebhookPost } from '@/app/api/webhooks/payments/route'
import { POST as cronReleasePost } from '@/app/api/cron/release-reservations/route'
import { reserveStockForOrder, linkReservationsToOrder } from '@/lib/commerce/inventory'

describe('Webhooks & Cron API integration (/api/webhooks/*, /api/cron/*)', () => {
  beforeEach(async () => {
    env.reset()
    cookiesMock.clear()
    process.env.RAZORPAY_WEBHOOK_SECRET = QA_RAZORPAY_TEST_KEYS.webhookSecret
    process.env.CRON_SECRET = 'cron_secret_test_nexastore_qa'
  })

  it('rejects unsigned, unknown-provider, and tampered webhooks cleanly with 401', async () => {
    await expectApiEnvelope(
      await paymentWebhookPost(new Request('http://127.0.0.1/api/webhooks/payments', { method: 'POST', body: '{}' })),
      401,
      false,
    )
    await expectApiEnvelope(
      await paymentWebhookPost(
        new Request('http://127.0.0.1/api/webhooks/payments', {
          method: 'POST',
          headers: { 'x-unknown-provider-sig': 'abc' },
          body: '{}',
        }),
      ),
      401,
      false,
    )
    await expectApiEnvelope(
      await paymentWebhookPost(
        new Request('http://127.0.0.1/api/webhooks/payments', {
          method: 'POST',
          headers: { 'x-razorpay-signature': 'tampered_sig_hex' },
          body: JSON.stringify({ id: 'evt_tamper', event: 'payment.captured' }),
        }),
      ),
      401,
      false,
    )
  })

  it('handles duplicate webhooks idempotently and authorizes cron reservation cleanup', async () => {
    const res = await reserveStockForOrder({
      orderNumber: 'NX-WH-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-GAN-140', productId: 'prod_qa-gan-charger', quantity: 2, sku: 'QA-GAN-140' }],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_wh_1',
        orderNumber: 'NX-WH-1',
        email: TEST_USERS.customer.email,
        status: 'pending_payment',
        paymentStatus: 'pending',
        fulfillmentStatus: 'unfulfilled',
        grandTotal: 4000,
        shippingMethod: 'standard',
        items: [{ variant: 'var_QA-GAN-140', product: 'prod_qa-gan-charger', quantity: 2, title: 'Charger', sku: 'QA-GAN-140' }],
      },
    } as never)
    await linkReservationsToOrder(res.reservationIds, 'ord_wh_1')
    await env.payload.create({
      collection: 'payments',
      data: {
        id: 'pay_wh_1',
        order: 'ord_wh_1',
        provider: 'razorpay',
        status: 'pending',
        amount: 4000,
        providerPaymentIntentId: 'order_wh_rzp_1',
        gatewayOrderId: 'order_wh_rzp_1',
      },
    } as never)

    const body = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_qa_wh_1',
        event: 'payment.captured',
        orderId: 'ord_wh_1',
        orderNumber: 'NX-WH-1',
        razorpayOrderId: 'order_wh_rzp_1',
        razorpayPaymentId: 'pay_qa_wh_1',
        amountPaise: 400000,
      }),
    )
    const sig = signRazorpayWebhookBody(body)

    const first = await paymentWebhookPost(
      new Request('http://127.0.0.1/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_qa_wh_1' },
        body,
      }),
    )
    await expectApiEnvelope(first, 200, true)

    const dup = await paymentWebhookPost(
      new Request('http://127.0.0.1/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_qa_wh_1' },
        body,
      }),
    )
    const dupJson = await expectApiEnvelope(dup, 200, true)
    expect((dupJson.data as { deduplicated: boolean }).deduplicated).toBe(true)

    // Stock decremented exactly once (20 - 2 = 18)
    const variant = env.tables.get('product-variants')!.find((v) => v.sku === 'QA-GAN-140')!
    expect(variant.stock).toBe(18)

    // Cron auth
    await expectApiEnvelope(await cronReleasePost(new Request('http://127.0.0.1/api/cron/release-reservations', { method: 'POST' })), 401, false)
    await expectApiEnvelope(
      await cronReleasePost(
        new Request('http://127.0.0.1/api/cron/release-reservations', {
          method: 'POST',
          headers: { authorization: 'Bearer cron_secret_test_nexastore_qa' },
        }),
      ),
      200,
      true,
    )
  })
})
