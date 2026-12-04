import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv } from '../helpers/mock-payload-db'
import { buildRazorpayWebhookEvent, QA_RAZORPAY_TEST_KEYS, signRazorpayWebhookBody } from '../fixtures/razorpay-payloads'
import { expectApiEnvelope } from '../helpers/api-assertions'

const env = createMockPayloadEnv()

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => env.revalidatedTags.push(t),
  revalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

import { POST as webhookPost } from '@/app/api/webhooks/payments/route'
import { linkReservationsToOrder, reserveStockForOrder } from '@/lib/commerce/inventory'
import { reconcileMissedRazorpayWebhook } from '@/lib/commerce/payments'

describe('Razorpay Test Mode webhooks, out-of-order safety & missed webhook reconciliation', () => {
  beforeEach(async () => {
    env.reset()
    process.env.RAZORPAY_KEY_ID = QA_RAZORPAY_TEST_KEYS.keyId
    process.env.RAZORPAY_KEY_SECRET = QA_RAZORPAY_TEST_KEYS.keySecret
    process.env.RAZORPAY_WEBHOOK_SECRET = QA_RAZORPAY_TEST_KEYS.webhookSecret

    const res = await reserveStockForOrder({
      orderNumber: 'NX-RZP-TEST-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-ANC-BLK', productId: 'prod_qa-anc-headphones', quantity: 1, sku: 'QA-ANC-BLK' }],
    })
    if (!res.ok) throw new Error('Failed test reserve')

    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_rzp_t1',
        orderNumber: 'NX-RZP-TEST-1',
        email: 'qa.customer@nexastore.test',
        status: 'pending_payment',
        paymentStatus: 'pending',
        fulfillmentStatus: 'unfulfilled',
        grandTotal: 12000,
        shippingMethod: 'standard',
        items: [{ variant: 'var_QA-ANC-BLK', product: 'prod_qa-anc-headphones', quantity: 1, title: 'Headphones', sku: 'QA-ANC-BLK' }],
      },
    } as never)
    await linkReservationsToOrder(res.reservationIds, 'ord_rzp_t1')
    await env.payload.create({
      collection: 'payments',
      data: {
        id: 'pay_rzp_t1',
        order: 'ord_rzp_t1',
        provider: 'razorpay',
        status: 'pending',
        amount: 12000,
        providerPaymentIntentId: 'order_rzp_t1',
        gatewayOrderId: 'order_rzp_t1',
      },
    } as never)
  })

  it('processes payment.captured -> order.paid -> refund.processed safely with deduplication & single stock decrement', async () => {
    const capBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_cap_1',
        event: 'payment.captured',
        orderId: 'ord_rzp_t1',
        orderNumber: 'NX-RZP-TEST-1',
        razorpayOrderId: 'order_rzp_t1',
        razorpayPaymentId: 'pay_rzp_cap_1',
        amountPaise: 1200000,
      }),
    )
    const capRes = await webhookPost(
      new Request('http://127.0.0.1/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-razorpay-signature': signRazorpayWebhookBody(capBody), 'x-razorpay-event-id': 'evt_cap_1' },
        body: capBody,
      }),
    )
    await expectApiEnvelope(capRes, 200, true)

    // Subsequent order.paid event + out-of-order late payment.failed must keep stock at 9 and status confirmed
    const orderPaidBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_ord_paid_1',
        event: 'order.paid',
        orderId: 'ord_rzp_t1',
        orderNumber: 'NX-RZP-TEST-1',
        razorpayOrderId: 'order_rzp_t1',
        razorpayPaymentId: 'pay_rzp_cap_1',
        amountPaise: 1200000,
      }),
    )
    await expectApiEnvelope(
      await webhookPost(
        new Request('http://127.0.0.1/api/webhooks/payments', {
          method: 'POST',
          headers: { 'x-razorpay-signature': signRazorpayWebhookBody(orderPaidBody), 'x-razorpay-event-id': 'evt_ord_paid_1' },
          body: orderPaidBody,
        }),
      ),
      200,
      true,
    )

    const lateFailBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_late_fail_1',
        event: 'payment.failed',
        orderId: 'ord_rzp_t1',
        orderNumber: 'NX-RZP-TEST-1',
        razorpayOrderId: 'order_rzp_t1',
        razorpayPaymentId: 'pay_rzp_fail_old',
        amountPaise: 1200000,
        errorDescription: 'Stale failure event',
      }),
    )
    await expectApiEnvelope(
      await webhookPost(
        new Request('http://127.0.0.1/api/webhooks/payments', {
          method: 'POST',
          headers: { 'x-razorpay-signature': signRazorpayWebhookBody(lateFailBody), 'x-razorpay-event-id': 'evt_late_fail_1' },
          body: lateFailBody,
        }),
      ),
      200,
      true,
    )

    const orderMid = await env.payload.findByID({ collection: 'orders', id: 'ord_rzp_t1' } as never) as { status: string; paymentStatus: string; shipment?: { carrier?: string } }
    expect(orderMid.status).toBe('confirmed')
    expect(orderMid.paymentStatus).toBe('paid')
    expect(orderMid.shipment?.carrier).toBeTruthy()
    expect(env.tables.get('product-variants')!.find((v) => v.sku === 'QA-ANC-BLK')!.stock).toBe(9)

    // refund.processed restocks stock back to 10
    const refundBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_rfnd_1',
        event: 'refund.processed',
        orderId: 'ord_rzp_t1',
        orderNumber: 'NX-RZP-TEST-1',
        razorpayOrderId: 'order_rzp_t1',
        razorpayPaymentId: 'pay_rzp_cap_1',
        amountPaise: 1200000,
        refundId: 'rfnd_qa_full_1',
        refundAmountPaise: 1200000,
      }),
    )
    await expectApiEnvelope(
      await webhookPost(
        new Request('http://127.0.0.1/api/webhooks/payments', {
          method: 'POST',
          headers: { 'x-razorpay-signature': signRazorpayWebhookBody(refundBody), 'x-razorpay-event-id': 'evt_rfnd_1' },
          body: refundBody,
        }),
      ),
      200,
      true,
    )
    expect(env.tables.get('product-variants')!.find((v) => v.sku === 'QA-ANC-BLK')!.stock).toBe(10)
  })

  it('guarantees fulfillment does not trigger on failed payment and reconciles missed capture cleanly', async () => {
    const failBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_fail_first',
        event: 'payment.failed',
        orderId: 'ord_rzp_t1',
        orderNumber: 'NX-RZP-TEST-1',
        razorpayOrderId: 'order_rzp_t1',
        razorpayPaymentId: 'pay_rzp_f1',
        amountPaise: 1200000,
        errorDescription: 'UPI PIN incorrect',
      }),
    )
    await expectApiEnvelope(
      await webhookPost(
        new Request('http://127.0.0.1/api/webhooks/payments', {
          method: 'POST',
          headers: { 'x-razorpay-signature': signRazorpayWebhookBody(failBody), 'x-razorpay-event-id': 'evt_fail_first' },
          body: failBody,
        }),
      ),
      200,
      true,
    )

    const orderFailed = await env.payload.findByID({ collection: 'orders', id: 'ord_rzp_t1' } as never) as { status: string; fulfillmentStatus: string; shipment?: { carrier?: string } }
    expect(orderFailed.status).toBe('payment_failed')
    expect(orderFailed.fulfillmentStatus).toBe('unfulfilled')
    expect(orderFailed.shipment?.carrier).toBeUndefined()

    // Now reconcile missed webhook where gateway shows a later captured payment
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ items: [{ id: 'pay_missed_cap_2', status: 'captured', amount: 1200000, currency: 'INR' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    const reconciled = await reconcileMissedRazorpayWebhook({ orderId: 'ord_rzp_t1', razorpayOrderId: 'order_rzp_t1' })
    expect(reconciled.outcome).toBe('captured')
    expect(reconciled.order.paymentStatus).toBe('paid')
    fetchSpy.mockRestore()
  })
})
