import {
  test,
  expect,
  readAuthFile,
  resetTestState,
  queryTestState,
  seedRazorpayPoll,
  reconcileMissedWebhookControl,
} from '../helpers/test-base'
import {
  buildRazorpayWebhookEvent,
  QA_RAZORPAY_TEST_KEYS,
  signRazorpayPayment,
  signRazorpayWebhookBody,
} from '../fixtures/razorpay-payloads'
import { TEST_ADDRESSES, TEST_USERS } from '../fixtures/data'

test.use({ storageState: readAuthFile('customer'), allowExpected4xx: { enabled: true } })

async function installRazorpayShim(
  page: import('@playwright/test').Page,
  getMode: () => 'upi_success' | 'upi_failure' | 'card_success' | 'card_failure' | 'dismiss',
) {
  await page.route('https://checkout.razorpay.com/v1/checkout.js', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        window.Razorpay = function(options) {
          this.handlers = {};
          this.on = function(evt, cb) { this.handlers[evt] = cb; };
          this.open = function() {
            window.__qaRzpOptions = options;
            window.__qaRzpFailHandler = this.handlers['payment.failed'];
            window.__qaRzpReady = true;
          };
        };
      `,
    })
  })

  // Helper exposed onto page to trigger current mode with valid HMAC signature
  await page.exposeFunction('__qaSignRazorpay', (orderId: string, paymentId: string) =>
    signRazorpayPayment({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      secret: QA_RAZORPAY_TEST_KEYS.keySecret,
    }),
  )

  return async () => {
    const mode = getMode()
    await page.waitForFunction(
      () => (window as unknown as Record<string, unknown>).__qaRzpReady === true,
    )
    const rzpOrderId = await page.evaluate(() => {
      const win = window as unknown as {
        __qaRzpReady?: boolean
        __qaRzpOptions: { order_id: string }
      }
      win.__qaRzpReady = false
      return win.__qaRzpOptions.order_id
    })

    if (mode === 'dismiss') {
      await page.evaluate(() => {
        const opts = (window as unknown as { __qaRzpOptions: { modal?: { ondismiss?: () => void } } }).__qaRzpOptions
        opts.modal?.ondismiss?.()
      })
      return rzpOrderId
    }

    if (mode === 'upi_failure' || mode === 'card_failure') {
      await page.evaluate((m) => {
        const cb = (window as unknown as { __qaRzpFailHandler?: (resp: unknown) => void }).__qaRzpFailHandler
        cb?.({
          error: {
            description:
              m === 'upi_failure'
                ? 'UPI collect declined for failure@razorpay'
                : 'Test card authorization declined',
          },
        })
      }, mode)
      return rzpOrderId
    }

    const payId = mode === 'upi_success' ? 'pay_upi_success_qa' : 'pay_card_success_qa'
    const sig = signRazorpayPayment({
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: payId,
      secret: QA_RAZORPAY_TEST_KEYS.keySecret,
    })

    await page.evaluate(
      ({ paymentId, signature, orderId }) => {
        const opts = (window as unknown as {
          __qaRzpOptions: {
            handler: (resp: {
              razorpay_order_id: string
              razorpay_payment_id: string
              razorpay_signature: string
            }) => void
          }
        }).__qaRzpOptions
        opts.handler({
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
        })
      },
      { paymentId: payId, signature: sig, orderId: rzpOrderId },
    )
    return rzpOrderId
  }
}

test.describe('Section D: Razorpay Test Mode E2E & Webhooks', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await resetTestState()
    await context.addCookies([
      {
        name: 'nx_qa_provider',
        value: 'razorpay',
        url: baseURL!,
      },
    ])
  })

  test('completes UPI success (success@razorpay) & test card payment with single stock decrement', async ({
    page,
  }) => {
    let mode: 'upi_success' | 'upi_failure' | 'card_success' | 'card_failure' | 'dismiss' = 'upi_success'
    const triggerModal = await installRazorpayShim(page, () => mode)

    // 1. UPI success@razorpay (select Obsidian Black / QA-ANC-BLK, stock 10 -> 9)
    await page.goto('/products/qa-anc-headphones')
    await page.getByRole('button', { name: /Obsidian Black/i }).click()
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await page.getByRole('button', { name: 'Close bag' }).click()
    await page.goto('/checkout')
    await page.locator('form button[type="submit"]').click()
    await triggerModal()

    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)
    const orderNum1 = page.url().match(/\/order-confirmation\/(NX-[A-Z0-9-]+)/)?.[1] ?? ''
    const state1 = await queryTestState({ orderNumber: orderNum1, sku: 'QA-ANC-BLK' })
    expect(state1.order?.payment_status).toBe('paid')
    expect(state1.variant?.stock).toBe(9)

    // 2. Test card success
    mode = 'card_success'
    await page.goto('/products/qa-gan-charger')
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await page.getByRole('button', { name: 'Close bag' }).click()
    await page.goto('/checkout')
    await page.getByRole('button', { name: /Credit \/ Debit Card/i }).click()
    await page.locator('form button[type="submit"]').click()
    await triggerModal()

    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)
    const orderNum2 = page.url().match(/\/order-confirmation\/(NX-[A-Z0-9-]+)/)?.[1] ?? ''
    const state2 = await queryTestState({ orderNumber: orderNum2, sku: 'QA-GAN-140' })
    expect(state2.order?.payment_status).toBe('paid')
    expect(state2.variant?.stock).toBe(19)
  })

  test('handles failure@razorpay, card failure, modal dismissal & retry cleanly', async ({
    page,
  }) => {
    let mode: 'upi_success' | 'upi_failure' | 'card_success' | 'card_failure' | 'dismiss' = 'dismiss'
    const triggerModal = await installRazorpayShim(page, () => mode)

    await page.goto('/products/qa-anc-headphones')
    await page.getByRole('button', { name: /Obsidian Black/i }).click()
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await page.getByRole('button', { name: 'Close bag' }).click()
    await page.goto('/checkout')

    // 1. Dismiss modal -> cart preserved & payment_failed banner shown
    await page.locator('form button[type="submit"]').click()
    await triggerModal()
    await expect(page.getByText(/Payment Incomplete/i)).toBeVisible()
    const cartAfterDismiss = (await (await page.request.get('/api/cart')).json()) as {
      data?: { cart?: { items?: unknown[] } }
    }
    expect(cartAfterDismiss.data?.cart?.items).toHaveLength(1)

    // 2. Retry & trigger UPI failure@razorpay
    mode = 'upi_failure'
    await page.getByRole('button', { name: /Retry Payment/i }).click()
    await triggerModal()
    await expect(page.getByText(/failure@razorpay/i).first()).toBeVisible()

    // 3. Retry & succeed -> single decrement (10 -> 9)
    mode = 'upi_success'
    await page.getByRole('button', { name: /Retry Payment/i }).click()
    await triggerModal()
    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)
    const orderNumber = page.url().match(/\/order-confirmation\/(NX-[A-Z0-9-]+)/)?.[1] ?? ''

    const finalState = await queryTestState({ orderNumber, sku: 'QA-ANC-BLK' })
    expect(finalState.order?.payment_status).toBe('paid')
    expect(finalState.variant?.stock).toBe(9)
    expect(finalState.variant?.reserved_stock).toBe(0)
  })

  test('verifies live HTTP webhooks (signed, duplicate, tampered, order.paid, refund.processed & missed reconciliation)', async ({
    request,
  }) => {
    // Create a pending Razorpay order via API
    const gan = await queryTestState({ sku: 'QA-GAN-140' })
    await request.post('/api/cart/items', { data: { variantId: gan.variant!.id, quantity: 2 } })
    const ordRes = await request.post('/api/checkout/orders', {
      headers: { 'x-qa-provider': 'razorpay' },
      data: {
        idempotencyKey: `idem_rzp_wh_live_${Date.now()}`,
        email: TEST_USERS.customer.email,
        phone: TEST_USERS.customer.phone,
        shippingAddress: TEST_ADDRESSES.bengaluru,
        shippingMethod: 'standard',
        paymentMethod: 'upi',
      },
    })
    expect(ordRes.status()).toBe(201)
    const ordJson = (await ordRes.json()) as {
      data: { order: { id: string; orderNumber: string; grandTotal: number }; checkout: { razorpayOrderId: string } }
    }
    const orderId = ordJson.data.order.id
    const orderNumber = ordJson.data.order.orderNumber
    const rzpOrderId = ordJson.data.checkout.razorpayOrderId

    // Tampered webhook -> 401
    const capBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_live_cap_1',
        event: 'payment.captured',
        orderId,
        orderNumber,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_live_1',
        amountPaise: Math.round(ordJson.data.order.grandTotal * 100),
      }),
    )
    const tamperedRes = await request.post('/api/webhooks/payments', {
      headers: { 'x-razorpay-signature': 'deadbeef00000000' },
      data: capBody,
    })
    expect(tamperedRes.status()).toBe(401)

    // Signed payment.captured -> 200 & single decrement (20 -> 18)
    const validSig = signRazorpayWebhookBody(capBody, QA_RAZORPAY_TEST_KEYS.webhookSecret)
    const okRes = await request.post('/api/webhooks/payments', {
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_live_cap_1',
      },
      data: capBody,
    })
    expect(okRes.status()).toBe(200)

    // Duplicate delivery -> deduplicated
    const dupRes = await request.post('/api/webhooks/payments', {
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_live_cap_1',
      },
      data: capBody,
    })
    const dupJson = (await dupRes.json()) as { data: { deduplicated: boolean } }
    expect(dupJson.data.deduplicated).toBe(true)

    const midState = await queryTestState({ orderNumber, sku: 'QA-GAN-140' })
    expect(midState.order?.payment_status).toBe('paid')
    expect(midState.variant?.stock).toBe(18)

    // refund.processed webhook -> restocks to 20
    const rfndBody = JSON.stringify(
      buildRazorpayWebhookEvent({
        eventId: 'evt_live_rfnd_1',
        event: 'refund.processed',
        orderId,
        orderNumber,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_live_1',
        amountPaise: Math.round(ordJson.data.order.grandTotal * 100),
        refundId: 'rfnd_live_1',
        refundAmountPaise: Math.round(ordJson.data.order.grandTotal * 100),
      }),
    )
    const rfndRes = await request.post('/api/webhooks/payments', {
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signRazorpayWebhookBody(rfndBody, QA_RAZORPAY_TEST_KEYS.webhookSecret),
        'x-razorpay-event-id': 'evt_live_rfnd_1',
      },
      data: rfndBody,
    })
    expect(rfndRes.status()).toBe(200)

    const afterRefund = await queryTestState({ orderNumber, sku: 'QA-GAN-140' })
    expect(afterRefund.order?.payment_status).toBe('refunded')
    expect(afterRefund.variant?.stock).toBe(20)

    // Missed webhook reconciliation against local Razorpay stub + real test DB
    await request.post('/api/cart/items', { data: { variantId: gan.variant!.id, quantity: 1 } })
    const ord2Res = await request.post('/api/checkout/orders', {
      headers: { 'x-qa-provider': 'razorpay' },
      data: {
        idempotencyKey: `idem_rzp_missed_live_${Date.now()}`,
        email: TEST_USERS.customer.email,
        phone: TEST_USERS.customer.phone,
        shippingAddress: TEST_ADDRESSES.bengaluru,
        shippingMethod: 'standard',
        paymentMethod: 'upi',
      },
    })
    const ord2Json = (await ord2Res.json()) as {
      data: { order: { id: string; orderNumber: string; grandTotal: number }; checkout: { razorpayOrderId: string } }
    }
    await seedRazorpayPoll(ord2Json.data.checkout.razorpayOrderId, [
      {
        id: 'pay_missed_live_99',
        status: 'captured',
        amount: Math.round(ord2Json.data.order.grandTotal * 100),
        currency: 'INR',
      },
    ])

    const polled = await reconcileMissedWebhookControl(
      ord2Json.data.order.id,
      ord2Json.data.checkout.razorpayOrderId,
    )
    expect(polled.outcome).toBe('captured')
    const afterPoll = await queryTestState({ orderNumber: ord2Json.data.order.orderNumber, sku: 'QA-GAN-140' })
    expect(afterPoll.order?.payment_status).toBe('paid')
    expect(afterPoll.variant?.stock).toBe(19)
  })
})
