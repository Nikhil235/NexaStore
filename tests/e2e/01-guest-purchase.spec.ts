import { test, expect, resetTestState, queryTestState } from '../helpers/test-base'

test.describe('Journey 1: Guest discovery and purchase', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('searches from home, selects variant, applies coupon, completes guest demo checkout & verifies tracking', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Audio, desk, and charging gear built to last/i })).toBeVisible()

    // Open instant search overlay & search product
    await page.getByRole('button', { name: /Open instant search/i }).click()
    const searchInput = page.getByPlaceholder(/Search headphones, mechanical keyboards/i)
    await expect(searchInput).toBeVisible()
    await searchInput.fill('Kora Reference')

    const searchLink = page.getByRole('dialog', { name: 'Search NexaStore' }).getByRole('link', {
      name: /Kora Reference ANC Headphones/i,
    })
    await expect(searchLink).toBeVisible()
    await searchLink.click()

    await expect(page).toHaveURL(/\/products\/qa-anc-headphones/)

    // Select second variant (Warm Sand / Studio Pack - ₹12,500)
    await page.getByRole('button', { name: /Warm Sand/i }).click()
    await expect(page.locator('span', { hasText: 'SKU QA-ANC-SND' })).toBeVisible()

    // Add to bag & navigate to /cart
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await expect(page.getByRole('dialog', { name: 'Shopping Bag' })).toBeVisible()
    await page.getByRole('button', { name: 'Close bag' }).click()

    await page.goto('/cart')
    await expect(page.getByRole('heading', { name: /Your Bag \(1\)/i })).toBeVisible()

    // Apply coupon QA10PCT (10% of 12,500 = 1,250)
    await page.getByPlaceholder(/Try NEXA10|Enter promo code|promo code/i).fill('QA10PCT')
    await page.getByRole('button', { name: /^Apply$/i }).click()
    await expect(page.getByText(/QA10PCT applied/i).first()).toBeVisible()

    // Proceed to checkout
    await page.getByRole('link', { name: /Proceed to Checkout/i }).click()
    await expect(page).toHaveURL(/\/checkout/)

    // Enter guest address & details
    await page.getByPlaceholder('name@example.in').fill('guest.buyer@nexastore.test')
    await page.getByPlaceholder('+91 98765 43210').fill('9880155432')
    await page.locator('input[autocomplete="name"]').fill('Guest Buyer')
    await page.getByPlaceholder('560038').fill('560038')
    await page.locator('input[autocomplete="address-line1"]').fill('42 12th Main Indiranagar')
    await page.locator('input[autocomplete="address-level2"]').fill('Bengaluru')

    // Select shipping method (Standard Insured Delhivery)
    await page.getByRole('button', { name: /Standard Insured \(Delhivery\)/i }).click()
    await expect(page.getByText(/Total Payable/i)).toBeVisible()
    await expect(page.getByText('-₹1,250').first()).toBeVisible()

    // Place order & complete demo payment
    await page.locator('form button[type="submit"]').click()
    const modal = page.getByRole('dialog', { name: 'NexaPay Interactive Test Gateway' })
    await expect(modal).toBeVisible()
    await modal.getByRole('button', { name: /Simulate Successful Payment/i }).click()

    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)
    const orderNumber = page.url().match(/\/order-confirmation\/(NX-[A-Z0-9-]+)/)?.[1] ?? ''
    expect(orderNumber).toMatch(/^NX-/)
    await expect(page.getByText(orderNumber).first()).toBeVisible()

    // Verify order appears in Order Tracking
    await page.goto(`/orders/track?orderNumber=${encodeURIComponent(orderNumber)}`)
    await page.getByPlaceholder(/email/i).fill('guest.buyer@nexastore.test')
    await page.getByRole('button', { name: /^Track$/i }).click()
    await expect(page.getByText(orderNumber).first()).toBeVisible()
    await expect(page.getByText(/confirmed/i).first()).toBeVisible()

    const state = await queryTestState({ orderNumber, sku: 'QA-ANC-SND' })
    expect(state.order?.status).toBe('confirmed')
    expect(state.order?.payment_status).toBe('paid')
    expect(state.variant?.stock).toBe(7)
    expect(state.variant?.reserved_stock).toBe(0)
  })
})
