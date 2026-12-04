import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv } from '../helpers/mock-payload-db'
import { QA_RAZORPAY_TEST_KEYS, signRazorpayPayment, signRazorpayWebhookBody } from '../fixtures/razorpay-payloads'

const env = createMockPayloadEnv()

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
}))

vi.mock('@/hooks/revalidate', () => ({
  CACHE_TAGS: {
    PRODUCTS_LIST: 'products-list',
    product: (slug: string) => `product:${slug}`,
  },
  safeRevalidateTag: (t: string) => env.revalidatedTags.push(t),
  safeRevalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => env.revalidatedTags.push(t),
  revalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

import { verifyRazorpayPaymentSignature } from '@/lib/commerce/payment-crypto'
import {
  reconcileMissedRazorpayWebhook,
  reconcilePaymentFailed,
  reconcilePaymentRefunded,
  reconcilePaymentSucceeded,
  verifyWebhookSignature,
} from '@/lib/commerce/payments'
import { reserveStockForOrder, linkReservationsToOrder } from '@/lib/commerce/inventory'

describe('Payment security: signatures, out-of-order safety, refunds & missed webhook reconciliation', () => {
  beforeEach(() => {
    env.reset()
    process.env.RAZORPAY_KEY_ID = QA_RAZORPAY_TEST_KEYS.keyId
    process.env.RAZORPAY_KEY_SECRET = QA_RAZORPAY_TEST_KEYS.keySecret
    process.env.RAZORPAY_WEBHOOK_SECRET = QA_RAZORPAY_TEST_KEYS.webhookSecret
    process.env.RESEND_API_KEY = ''
  })

  it('verifies valid Razorpay Checkout HMAC-SHA256 signatures and rejects tampered/empty ones', () => {
    const rzpOrderId = 'order_qa_12345'
    const rzpPayId = 'pay_qa_67890'
    const sig = signRazorpayPayment({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPayId })

    expect(verifyRazorpayPaymentSignature({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPayId, razorpaySignature: sig })).toBe(true)
    expect(verifyRazorpayPaymentSignature({ razorpayOrderId: rzpOrderId, razorpayPaymentId: 'pay_tampered', razorpaySignature: sig })).toBe(false)
    expect(verifyRazorpayPaymentSignature({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPayId, razorpaySignature: `${sig.slice(0, -4)}ffff` })).toBe(false)
    expect(verifyRazorpayPaymentSignature({ razorpayOrderId: rzpOrderId, razorpayPaymentId: rzpPayId, razorpaySignature: 'short' })).toBe(false)
  })

  it('verifies webhook HMAC signatures and ignores stale failure after capture (out-of-order safety)', async () => {
    const raw = JSON.stringify({ event: 'payment.captured', id: 'evt_1' })
    const validSig = signRazorpayWebhookBody(raw)
    expect(verifyWebhookSignature({ provider: 'razorpay', rawBody: raw, signatureHeader: validSig })).toBe(true)
    expect(verifyWebhookSignature({ provider: 'razorpay', rawBody: `${raw} `, signatureHeader: validSig })).toBe(false)

    // Create order + reservation
    const res = await reserveStockForOrder({
      orderNumber: 'NX-PAY-100',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-ANC-BLK', productId: 'prod_qa-anc-headphones', quantity: 2, sku: 'QA-ANC-BLK' }],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_pay_100',
        orderNumber: 'NX-PAY-100',
        email: 'qa.customer@nexastore.test',
        status: 'pending_payment',
        paymentStatus: 'pending',
        fulfillmentStatus: 'unfulfilled',
        grandTotal: 24000,
        shippingMethod: 'standard',
        items: [{ variant: 'var_QA-ANC-BLK', product: 'prod_qa-anc-headphones', quantity: 2, title: 'ANC Headphones', sku: 'QA-ANC-BLK' }],
      },
    } as never)
    await linkReservationsToOrder(res.reservationIds, 'ord_pay_100')
    await env.payload.create({
      collection: 'payments',
      data: {
        id: 'payrec_100',
        order: 'ord_pay_100',
        provider: 'razorpay',
        status: 'pending',
        amount: 24000,
        providerPaymentIntentId: 'order_qa_100',
        gatewayOrderId: 'order_qa_100',
      },
    } as never)

    await reconcilePaymentSucceeded({
      orderId: 'ord_pay_100',
      providerPaymentIntentId: 'order_qa_100',
      gatewayPaymentId: 'pay_qa_100',
    })

    // Delayed/out-of-order failure must NOT downgrade already-paid order
    const afterLateFail = await reconcilePaymentFailed({
      orderId: 'ord_pay_100',
      providerPaymentIntentId: 'order_qa_100',
      failureReason: 'Delayed failed webhook',
    })
    expect(afterLateFail.status).toBe('confirmed')
    expect(afterLateFail.paymentStatus).toBe('paid')

    // Partial then final refund + restock once
    await reconcilePaymentRefunded({
      orderId: 'ord_pay_100',
      refundAmountInr: 4000,
      gatewayRefundId: 'rfnd_part_1',
    })
    const vMid = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-ANC-BLK' } as never) as { stock: number }
    expect(vMid.stock).toBe(8) // partial refund does not restock entire order

    await reconcilePaymentRefunded({
      orderId: 'ord_pay_100',
      refundAmountInr: 20000,
      gatewayRefundId: 'rfnd_final_2',
    })
    const vFinal = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-ANC-BLK' } as never) as { stock: number }
    expect(vFinal.stock).toBe(10)
  })

  it('reconciles missed Razorpay webhooks via /v1/orders/:id/payments without double decrement', async () => {
    const res = await reserveStockForOrder({
      orderNumber: 'NX-MISS-1',
      ttlMinutes: 15,
      items: [{ variantId: 'var_QA-GAN-140', productId: 'prod_qa-gan-charger', quantity: 1, sku: 'QA-GAN-140' }],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    await env.payload.create({
      collection: 'orders',
      data: {
        id: 'ord_miss_1',
        orderNumber: 'NX-MISS-1',
        email: 'qa.customer@nexastore.test',
        status: 'pending_payment',
        paymentStatus: 'pending',
        fulfillmentStatus: 'unfulfilled',
        grandTotal: 2000,
        items: [{ variant: 'var_QA-GAN-140', product: 'prod_qa-gan-charger', quantity: 1, title: 'GaN Charger', sku: 'QA-GAN-140' }],
      },
    } as never)
    await linkReservationsToOrder(res.reservationIds, 'ord_miss_1')
    await env.payload.create({
      collection: 'payments',
      data: {
        id: 'payrec_miss_1',
        order: 'ord_miss_1',
        provider: 'razorpay',
        status: 'pending',
        amount: 2000,
        providerPaymentIntentId: 'order_qa_miss_1',
        gatewayOrderId: 'order_qa_miss_1',
      },
    } as never)

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [{ id: 'pay_captured_missed', status: 'captured', amount: 200000, currency: 'INR' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const firstPoll = await reconcileMissedRazorpayWebhook({
      orderId: 'ord_miss_1',
      razorpayOrderId: 'order_qa_miss_1',
    })
    expect(firstPoll.outcome).toBe('captured')
    expect(firstPoll.order.paymentStatus).toBe('paid')

    // Second poll short-circuits already_paid with zero additional stock change
    const secondPoll = await reconcileMissedRazorpayWebhook({
      orderId: 'ord_miss_1',
      razorpayOrderId: 'order_qa_miss_1',
    })
    expect(secondPoll.outcome).toBe('already_paid')

    const v = await env.payload.findByID({ collection: 'product-variants', id: 'var_QA-GAN-140' } as never) as { stock: number }
    expect(v.stock).toBe(19)
    fetchSpy.mockRestore()
  })
})
