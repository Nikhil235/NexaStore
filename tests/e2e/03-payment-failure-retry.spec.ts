import { test, expect, readAuthFile, resetTestState, queryTestState } from '../helpers/test-base'

test.use({ storageState: readAuthFile('customer') })

test.describe('Journey 3: Payment failure and retry', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('triggers payment failure, verifies payment_failed & released reservation + preserved cart, retries and commits stock once', async ({
    page,
  }) => {
    await page.goto('/products/qa-anc-headphones')
    await page.getByRole('button', { name: /Obsidian Black/i }).click()
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    await expect(page.getByRole('dialog', { name: 'Shopping Bag' })).toBeVisible()
    await page.getByRole('button', { name: 'Close bag' }).click()

    await page.goto('/checkout')
    await page.locator('form button[type="submit"]').click()

    const modal = page.getByRole('dialog', { name: 'NexaPay Interactive Test Gateway' })
    await expect(modal).toBeVisible()

    // Trigger simulated bank decline
    await modal.getByRole('button', { name: /Simulate Bank Decline/i }).click()
    await expect(page).toHaveURL(/\/order-confirmation\/NX-/)
    const orderNumber = page.url().match(/\/order-confirmation\/(NX-[A-Z0-9-]+)/)?.[1] ?? ''

    // Verify order status = payment_failed, reservation released, cart STILL has 1 item
    const failedState = await queryTestState({ orderNumber, sku: 'QA-ANC-BLK' })
    expect(failedState.order?.status).toBe('payment_failed')
    expect(failedState.order?.payment_status).toBe('failed')
    expect(failedState.variant?.stock).toBe(10)
    expect(failedState.variant?.reserved_stock).toBe(0)
    expect(failedState.reservations.every((r) => r.status !== 'active')).toBe(true)
    await expect(page.getByRole('button', { name: 'Open shopping bag' })).toContainText('1')

    // Retry payment directly on confirmation page
    await page.getByRole('button', { name: /Retry Payment/i }).click()

    // Poll briefly for state update after demo confirm
    await expect(page.getByText(/Order Confirmed/i).first()).toBeVisible({ timeout: 15_000 })

    const paidState = await queryTestState({ orderNumber, sku: 'QA-ANC-BLK' })
    expect(paidState.order?.status).toBe('confirmed')
    expect(paidState.order?.payment_status).toBe('paid')
    expect(paidState.variant?.stock).toBe(9)
    expect(paidState.variant?.reserved_stock).toBe(0)
  })
})
