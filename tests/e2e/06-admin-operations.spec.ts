import path from 'node:path'
import { test, expect, readAuthFile, resetTestState, queryTestState } from '../helpers/test-base'
import { TEST_ADDRESSES, TEST_USERS } from '../fixtures/data'

test.use({ storageState: readAuthFile('super_admin') })

test.describe('Journey 6: Super admin end-to-end operations & audit logs', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('creates product with image+variant, adjusts stock, ships order with AWB, creates coupon, moderates review, saves settings & verifies audit logs', async ({
    page,
    browser,
    baseURL,
  }) => {
    const suffix = Date.now().toString().slice(-5)
    const prodTitle = `QA E2E Acoustic Diffuser ${suffix}`
    const prodSku = `QA-NEW-RISER-${suffix}`
    const couponCode = `QAADM${suffix}`

    // Seed 1 confirmed order & 1 pending review from customer session
    const custCtx = await browser.newContext({ baseURL, storageState: readAuthFile('customer') })
    const ganState = await queryTestState({ sku: 'QA-GAN-140' })
    await custCtx.request.post('/api/cart/items', {
      data: { variantId: ganState.variant!.id, quantity: 1 },
    })
    const ordRes = await custCtx.request.post('/api/checkout/orders', {
      data: {
        idempotencyKey: `idem_adm_e2e_${Date.now()}`,
        email: TEST_USERS.customer.email,
        phone: TEST_USERS.customer.phone,
        shippingAddress: TEST_ADDRESSES.bengaluru,
        shippingMethod: 'standard',
        paymentMethod: 'upi',
      },
    })
    const ordJson = (await ordRes.json()) as { data: { order: { orderNumber: string } } }
    const orderNumber = ordJson.data.order.orderNumber
    await custCtx.request.post('/api/checkout/payments/confirm', {
      data: { orderNumber, outcome: 'succeed' },
    })

    const prodState = await queryTestState({ slug: 'qa-anc-headphones' })
    await custCtx.request.post('/api/reviews', {
      data: {
        productId: prodState.product!.id,
        rating: 5,
        title: 'Consistent studio reference headphones',
        body: 'Reliable passive isolation and solid machined yokes.',
      },
    })
    await custCtx.close()

    // 1. /dashboard/products: Create product with uploaded PNG + variant
    await page.goto('/dashboard/products')
    await expect(page.locator('table').getByText('Kora Reference ANC Headphones')).toBeVisible()
    await page.getByRole('button', { name: /New Product|Add Product/i }).first().click()
    await page.getByLabel(/Product Title/i).fill(prodTitle)
    await page.getByLabel(/Short Summary/i).fill('Precision Baltic birch desktop acoustic monitor riser.')
    await page.getByLabel(/Full Description/i).fill('Machined studio monitor stand engineered in Bengaluru for clean desk cable routing.')

    // Upload real PNG image fixture
    const pngPath = path.resolve(process.cwd(), 'tests/fixtures/qa-upload.png')
    await page.locator('input[type="file"]').setInputFiles(pngPath)
    await expect(page.getByText(/Product Gallery Images \(1 selected\)/i)).toBeVisible({ timeout: 30_000 })

    // Variant details (1st row)
    await page.getByLabel('Variant Title').first().fill('Natural Birch / Standard')
    await page.getByLabel('SKU').first().fill(prodSku)
    await page.getByLabel('Price (₹)').first().fill('3999')
    await page.getByLabel('Stock', { exact: true }).first().fill('12')

    await page.getByRole('button', { name: /^Create Product$/i }).click()
    await expect(page.locator('table').getByText(prodTitle).first()).toBeVisible()

    // 2. /dashboard/inventory: Adjust inventory for QA-GAN-140 (+5)
    await page.goto('/dashboard/inventory')
    const invRow = page.locator('tr', { hasText: 'QA-GAN-140' })
    await expect(invRow).toBeVisible()
    await invRow.getByRole('button', { name: /Adjust/i }).click()
    const stockModal = page.getByRole('dialog')
    await stockModal.locator('input[type="number"]').fill('5')
    await stockModal.getByRole('button', { name: /Commit Adjustment|Apply|Save|Update/i }).click()
    await expect(stockModal).toBeHidden()

    // 3. /dashboard/orders: Fulfill order + add tracking number
    await page.goto(`/dashboard/orders?q=${encodeURIComponent(orderNumber)}`)
    await page.getByText(orderNumber).first().click()
    const orderDrawer = page.getByRole('dialog')
    await expect(orderDrawer).toBeVisible()
    await expect(orderDrawer.getByLabel('Order Status')).toHaveValue('confirmed')
    await orderDrawer.getByLabel('Order Status').selectOption('shipped')
    await orderDrawer.getByLabel('Fulfillment Stage').selectOption('shipped')
    await orderDrawer.getByLabel('Courier Carrier').selectOption('Delhivery')
    await orderDrawer.getByLabel('AWB / Tracking Number').fill('DLVQA123456')
    await orderDrawer.getByRole('button', { name: /Save Dispatch Changes/i }).click()
    await expect(page.getByText(/Order fulfillment updated/i).first()).toBeVisible()

    // 4. /dashboard/coupons: Create unique admin promo coupon
    await page.goto('/dashboard/coupons')
    await page.getByRole('button', { name: /New Coupon/i }).click()
    await page.getByPlaceholder('NEXA15').fill(couponCode)
    await page.getByPlaceholder(/10% off/i).fill('15% off Admin QA promo')
    await page.getByRole('spinbutton', { name: /Percentage \(%\)/i }).fill('15')
    await page.getByLabel(/Min Order Subtotal/i).fill('1000')
    await page.getByRole('button', { name: /Create Coupon|Save Coupon/i }).click()
    await expect(page.getByText(couponCode).first()).toBeVisible()

    // 5. /dashboard/reviews: Approve pending review
    await page.goto('/dashboard/reviews')
    await page.getByRole('button', { name: /^pending$/i }).click()
    await expect(page.getByText('Consistent studio reference headphones')).toBeVisible()
    await page.getByRole('button', { name: /Approve/i }).first().click()

    // 6. /dashboard/settings: Update Free Shipping Threshold and save
    await page.goto('/dashboard/settings')
    await page.getByLabel(/Free Shipping Threshold/i).fill('2799')
    await page.getByRole('button', { name: /Save Store Settings/i }).click()
    await expect(page.getByText(/Store settings saved/i)).toBeVisible()

    // 7. /dashboard/audit-logs: Verify audit entries exist in UI & DB
    await page.goto('/dashboard/audit-logs')
    await expect(page.getByText(/product\.create/i).first()).toBeVisible()
    await expect(page.getByText(/inventory\.adjust/i).first()).toBeVisible()
    await expect(page.getByText(/coupon\.create/i).first()).toBeVisible()

    const dbState = await queryTestState({ orderNumber })
    expect(dbState.order?.status).toBe('shipped')
    expect(dbState.order?.shipment_tracking_number).toBe('DLVQA123456')
  })
})
