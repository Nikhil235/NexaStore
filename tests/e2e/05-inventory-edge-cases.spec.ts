import { test, expect, readAuthFile, resetTestState, queryTestState } from '../helpers/test-base'

test.use({ storageState: readAuthFile('customer'), allowExpected4xx: { enabled: true } })

test.describe('Journey 5: Inventory edge cases', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('buys last available unit, blocks excess quantity, shows Sold Out after purchase, and blocks second user', async ({
    page,
    browser,
    baseURL,
  }) => {
    const initial = await queryTestState({ sku: 'QA-KBD-LAST1' })
    expect(initial.variant?.stock).toBe(1)
    const lastUnitVariantId = initial.variant!.id

    await page.goto('/products/qa-limited-keyboard')

    // Select Last Unit variant (stock = 1)
    await page.getByRole('button', { name: /Last Unit/i }).click()

    // Increase quantity button should be disabled when availableStock = 1
    await expect(page.getByRole('button', { name: 'Increase quantity' })).toBeDisabled()

    // Direct API call to add more than available stock (> 1) returns 409 STOCK_LIMIT
    const overAddRes = await page.request.post('/api/cart/items', {
      data: { variantId: lastUnitVariantId, quantity: 2 },
    })
    expect(overAddRes.status()).toBe(409)

    // Add last 1 unit via UI & complete checkout
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await expect(page.getByRole('dialog', { name: 'Shopping Bag' })).toBeVisible()
    await page.getByRole('button', { name: 'Close bag' }).click()

    await page.goto('/checkout')
    await page.locator('form button[type="submit"]').click()
    const modal = page.getByRole('dialog', { name: 'NexaPay Interactive Test Gateway' })
    await expect(modal).toBeVisible()
    await modal.getByRole('button', { name: /Simulate Successful Payment/i }).click()
    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)

    // Reload PDP and verify Last Unit variant shows Sold Out
    await page.goto('/products/qa-limited-keyboard')
    const lastUnitBtn = page.getByRole('button', { name: /Last Unit/i })
    await expect(lastUnitBtn).toContainText(/Sold Out/i)
    await lastUnitBtn.click()
    await expect(page.getByText(/Currently Out of Stock/i)).toBeVisible()

    // Second user (customer2) in separate context cannot add/purchase QA-KBD-LAST1
    const secondContext = await browser.newContext({
      baseURL,
      storageState: readAuthFile('customer2'),
    })
    const secondPage = await secondContext.newPage()
    await secondPage.goto('/products/qa-limited-keyboard')
    await secondPage.getByRole('button', { name: /Last Unit/i }).click()
    await expect(secondPage.getByText(/Currently Out of Stock/i)).toBeVisible()

    const blockedRes = await secondPage.request.post('/api/cart/items', {
      data: { variantId: lastUnitVariantId, quantity: 1 },
    })
    expect(blockedRes.status()).toBe(409)
    await secondContext.close()
  })
})
