import { test, expect, resetTestState } from '../helpers/test-base'

test.use({ allowExpected4xx: { enabled: true } })

test.describe('Journey 4: Coupon edge cases', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('validates invalid, expired, below-minimum, valid, and remove coupon flows with live total updates', async ({
    page,
  }) => {
    // Add ₹2,000 VoltCraft 140W GaN Charger
    await page.goto('/products/qa-gan-charger')
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await expect(page.getByRole('dialog', { name: 'Shopping Bag' })).toBeVisible()
    await page.getByRole('button', { name: 'Close bag' }).click()

    await page.goto('/cart')
    await expect(page.getByRole('heading', { name: /Your Bag \(1\)/i })).toBeVisible()
    const couponInput = page.getByPlaceholder(/Try NEXA10|Enter promo code|promo code/i)
    const applyBtn = page.getByRole('button', { name: /^Apply$/i })

    // 1. Invalid code
    await couponInput.fill('BADCODE999')
    await applyBtn.click()
    await expect(page.getByText(/Coupon/i)).toBeVisible()
    await expect(page.getByText(/applied/i)).toHaveCount(0)

    // 2. Expired code
    await couponInput.fill('QAEXPIRED')
    await applyBtn.click()
    await expect(page.getByText(/expired/i).first()).toBeVisible()

    // 3. Below minimum order (QAMIN5000 requires ₹5,000; cart is ₹2,000)
    await couponInput.fill('QAMIN5000')
    await applyBtn.click()
    await expect(page.getByText(/Minimum order/i).first()).toBeVisible()

    // 4. Valid percentage coupon (QA10PCT -> 10% of 2,000 = ₹200 off)
    await couponInput.fill('QA10PCT')
    await applyBtn.click()
    await expect(page.getByText(/QA10PCT/i).first()).toBeVisible()
    await expect(page.getByText(/-₹200/).first()).toBeVisible()

    // 5. Remove coupon and verify totals restore cleanly
    await page.getByRole('button', { name: /Remove/i }).first().click()
    await expect(page.getByText(/-₹200/)).toHaveCount(0)
  })
})
