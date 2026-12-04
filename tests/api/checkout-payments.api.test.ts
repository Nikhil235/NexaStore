import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { QA_RAZORPAY_TEST_KEYS, signRazorpayPayment } from '../fixtures/razorpay-payloads'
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

import { POST as addItemPost } from '@/app/api/cart/items/route'
import { POST as quotePost } from '@/app/api/checkout/quote/route'
import { POST as createOrderPost } from '@/app/api/checkout/orders/route'
import { POST as confirmPost } from '@/app/api/checkout/payments/confirm/route'
import { POST as rzpVerifyPost } from '@/app/api/checkout/payments/razorpay/verify/route'
import { POST as cancelPost } from '@/app/api/checkout/payments/cancel/route'
import { POST as retryPost } from '@/app/api/checkout/payments/retry/route'

describe('Checkout & Payments API integration (/api/checkout/*)', () => {
  beforeEach(() => {
    env.reset()
    cookiesMock.clear()
    process.env.DEMO_PAYMENTS = 'true'
    process.env.RAZORPAY_KEY_ID = QA_RAZORPAY_TEST_KEYS.keyId
    process.env.RAZORPAY_KEY_SECRET = QA_RAZORPAY_TEST_KEYS.keySecret
    process.env.RAZORPAY_WEBHOOK_SECRET = QA_RAZORPAY_TEST_KEYS.webhookSecret
    process.env.QA_E2E_ISOLATED = 'true'
    process.env.QA_DEFAULT_PROVIDER = 'demo_gateway'
  })

  it('computes quote, enforces idempotency key on create order, prevents cross-user confirm, & supports fail+retry', async () => {
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))
    await addItemPost(
      new Request('http://127.0.0.1/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId: 'var_QA-ANC-BLK', quantity: 1 }),
      }),
    )

    const quoteRes = await quotePost(
      new Request('http://127.0.0.1/api/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shippingState: 'Maharashtra', pincode: '400050', shippingMethod: 'standard', paymentMethod: 'upi' }),
      }),
    )
    await expectApiEnvelope(quoteRes, 200, true)

    const orderPayload = {
      idempotencyKey: 'idem_checkout_qa_1',
      email: TEST_USERS.customer.email,
      phone: TEST_USERS.customer.phone,
      shippingAddress: TEST_ADDRESSES.bengaluru,
      billingSameAsShipping: true,
      shippingMethod: 'standard',
      paymentMethod: 'upi',
    }

    const firstOrderRes = await createOrderPost(
      new Request('http://127.0.0.1/api/checkout/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.0.1' },
        body: JSON.stringify(orderPayload),
      }),
    )
    const ordJson = await expectApiEnvelope(firstOrderRes, 201, true)
    const orderNumber = (ordJson.data as { order: { orderNumber: string } }).order.orderNumber

    // Replay same idempotencyKey -> returns 200 replayed without reserving twice
    const replayRes = await createOrderPost(
      new Request('http://127.0.0.1/api/checkout/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.0.2' },
        body: JSON.stringify(orderPayload),
      }),
    )
    const replayJson = await expectApiEnvelope(replayRes, 200, true)
    expect((replayJson.data as { replayed: boolean }).replayed).toBe(true)

    // Cross-user attempt (customer2 tries to confirm customer1 order) -> 403 FORBIDDEN
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer2.email))
    const idorConfirm = await confirmPost(
      new Request('http://127.0.0.1/api/checkout/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, outcome: 'succeed' }),
      }),
    )
    await expectApiEnvelope(idorConfirm, 403, false)

    // Owner triggers fail -> releases reservation, then retries & succeeds once
    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))
    const failConfirm = await confirmPost(
      new Request('http://127.0.0.1/api/checkout/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, outcome: 'fail', failureReason: 'Simulated fail' }),
      }),
    )
    await expectApiEnvelope(failConfirm, 200, true)
    const vMid = env.tables.get('product-variants')!.find((v) => v.sku === 'QA-ANC-BLK')!
    expect(vMid.reservedStock).toBe(0)
    expect(vMid.stock).toBe(10)

    const retryRes = await retryPost(
      new Request('http://127.0.0.1/api/checkout/payments/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.0.3' },
        body: JSON.stringify({ orderNumber, idempotencyKey: 'idem_retry_qa_1' }),
      }),
    )
    await expectApiEnvelope(retryRes, 201, true)

    const okConfirm = await confirmPost(
      new Request('http://127.0.0.1/api/checkout/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, outcome: 'succeed' }),
      }),
    )
    await expectApiEnvelope(okConfirm, 200, true)
    const vDone = env.tables.get('product-variants')!.find((v) => v.sku === 'QA-ANC-BLK')!
    expect(vDone.stock).toBe(9)
    expect(vDone.reservedStock).toBe(0)
  })

  it('verifies Razorpay signatures on /razorpay/verify & handles guest modal dismissal on /cancel', async () => {
    await addItemPost(
      new Request('http://127.0.0.1/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId: 'var_QA-GAN-140', quantity: 1 }),
      }),
    )

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'order_rzp_qa_verify' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const createRzp = await createOrderPost(
      new Request('http://127.0.0.1/api/checkout/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-qa-provider': 'razorpay', 'x-forwarded-for': '10.5.1.1' },
        body: JSON.stringify({
          idempotencyKey: 'idem_rzp_qa_1',
          email: 'guest.qa@nexastore.test',
          phone: '9880155432',
          shippingAddress: TEST_ADDRESSES.bengaluru,
          shippingMethod: 'standard',
          paymentMethod: 'upi',
        }),
      }),
    )
    const ordJson = await expectApiEnvelope(createRzp, 201, true)
    const orderNumber = (ordJson.data as { order: { orderNumber: string } }).order.orderNumber
    fetchSpy.mockRestore()

    // Invalid signature -> 400
    const badVerify = await rzpVerifyPost(
      new Request('http://127.0.0.1/api/checkout/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.1.2' },
        body: JSON.stringify({
          orderNumber,
          razorpay_order_id: 'order_rzp_qa_verify',
          razorpay_payment_id: 'pay_rzp_1',
          razorpay_signature: '00000000000000000000',
        }),
      }),
    )
    await expectApiEnvelope(badVerify, 400, false)

    // Cancel as wrong guest email -> 403
    const wrongCancel = await cancelPost(
      new Request('http://127.0.0.1/api/checkout/payments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, email: 'attacker@example.com', mode: 'cancelled' }),
      }),
    )
    await expectApiEnvelope(wrongCancel, 403, false)

    // Valid Razorpay signature -> 200 succeeded
    const sig = signRazorpayPayment({
      razorpayOrderId: 'order_rzp_qa_verify',
      razorpayPaymentId: 'pay_rzp_1',
    })
    const okVerify = await rzpVerifyPost(
      new Request('http://127.0.0.1/api/checkout/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.5.1.3' },
        body: JSON.stringify({
          orderNumber,
          razorpay_order_id: 'order_rzp_qa_verify',
          razorpay_payment_id: 'pay_rzp_1',
          razorpay_signature: sig,
        }),
      }),
    )
    await expectApiEnvelope(okVerify, 200, true)
  })
})
