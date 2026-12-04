import { test, expect, readAuthFile, resetTestState, queryTestState } from '../helpers/test-base'

test.use({ storageState: readAuthFile('customer') })

test.describe('Journey 2: Logged-in customer purchase', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('adds saved address, buys with coupon, verifies account order history, cleared cart & stock decrement', async ({
    page,
  }) => {
    // 1. Add a new address in /account/addresses
    await page.goto('/account/addresses')
    await page.getByRole('button', { name: /Add Address/i }).click()
    await page.getByPlaceholder('Label (Home / Studio)').fill('Studio HQ')
    await page.getByPlaceholder('Full Name').fill('Aarav Kulkarni')
    await page.getByPlaceholder('Phone (+91 98765 43210)').fill('9880155432')
    await page.getByPlaceholder('6-Digit Pincode').fill('110003')
    await page.getByPlaceholder('Flat / Street Address').fill('24 Jor Bagh Road')
    await page.getByPlaceholder('City').fill('New Delhi')
    await page.getByRole('button', { name: /Save Address/i }).click()
    await expect(page.getByText('24 Jor Bagh Road')).toBeVisible()

    // 2. Add Kora Headphones Obsidian Black variant to cart (QA-ANC-BLK stock 10)
    await page.goto('/products/qa-anc-headphones')
    await page.getByRole('button', { name: /Obsidian Black/i }).click()
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await expect(page.getByRole('dialog', { name: 'Shopping Bag' })).toBeVisible()
    await page.getByRole('button', { name: 'Close bag' }).click()

    // 3. Go to /checkout, pick Studio HQ saved address, wait for quote, apply QAFIXED500 & pay
    await page.goto('/checkout')
    await page.getByRole('button', { name: /Studio HQ/i }).click()
    await expect(page.getByText(/Calculating delivery window/i)).toHaveCount(0)
    await page.getByPlaceholder('Enter promo code').fill('QAFIXED500')
    await page.getByRole('button', { name: /^Apply$/i }).click()
    await expect(page.getByText(/QAFIXED500 applied/i).first()).toBeVisible()

    await page.locator('form button[type="submit"]').click()
    const modal = page.getByRole('dialog', { name: 'NexaPay Interactive Test Gateway' })
    await expect(modal).toBeVisible()
    await modal.getByRole('button', { name: /Simulate Successful Payment/i }).click()

    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)
    const orderNumber = page.url().match(/\/order-confirmation\/(NX-[A-Z0-9-]+)/)?.[1] ?? ''

    // 4. Verify cart badge cleared to 0
    await expect(page.getByRole('button', { name: 'Open shopping bag' })).toContainText('0')

    // 5. Verify order appears in account history
    await page.goto('/account/orders')
    await expect(page.getByText(orderNumber).first()).toBeVisible()

    // 6. Verify DB stock decreased by 1 (10 -> 9)
    const state = await queryTestState({ orderNumber, sku: 'QA-ANC-BLK' })
    expect(state.order?.payment_status).toBe('paid')
    expect(state.variant?.stock).toBe(9)
    expect(state.variant?.reserved_stock).toBe(0)
  })
})
