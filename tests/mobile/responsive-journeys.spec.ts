import fs from 'node:fs'
import path from 'node:path'
import { test, expect, readAuthFile, resetTestState, queryTestState } from '../helpers/test-base'

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page, route: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected on ${route} (${metrics.scrollWidth}px > ${metrics.innerWidth}px)`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1)
}

async function saveShot(page: import('@playwright/test').Page, projectName: string, fileName: string) {
  const dir = path.resolve(process.cwd(), 'tests/e2e/__screenshots__', projectName)
  fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: path.join(dir, fileName), fullPage: false })
}

test.describe('Responsive & mobile QA across 320px, 390px & 768px', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('renders key storefront pages cleanly without horizontal overflow and supports mobile drawers', async ({
    page,
  }, testInfo) => {
    const project = testInfo.project.name

    // 1. Home page + Mobile Nav Drawer + Search Overlay
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle').catch(() => null)
    await assertNoHorizontalOverflow(page, '/')
    await saveShot(page, project, '01-home.png')

    const menuToggle = page.getByRole('button', { name: /Toggle navigation menu/i })
    if (await menuToggle.isVisible()) {
      await expect(async () => {
        if (!(await page.locator('#mobile-nav-panel').isVisible())) {
          await menuToggle.click()
        }
        await expect(page.locator('#mobile-nav-panel')).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 15_000 })
      await assertNoHorizontalOverflow(page, '/#mobile-nav')
      await menuToggle.click()
    }

    await page.getByRole('button', { name: /Open instant search/i }).click()
    await expect(page.getByRole('dialog', { name: 'Search NexaStore' })).toBeVisible()
    await assertNoHorizontalOverflow(page, '/#search')
    await page.getByRole('button', { name: 'Close search' }).click()

    // 2. Catalog /products & PDP
    await page.goto('/products')
    await expect(page.getByRole('heading', { name: /All Products/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, '/products')
    await saveShot(page, project, '02-products.png')

    await page.goto('/products/qa-anc-headphones')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await assertNoHorizontalOverflow(page, '/products/qa-anc-headphones')
    await saveShot(page, project, '03-pdp.png')

    // 3. Add to bag -> Cart Drawer + /cart + /checkout
    await page.getByRole('button', { name: /Add to Bag/i }).first().click()
    const bagDrawer = page.getByRole('dialog', { name: 'Shopping Bag' })
    await expect(bagDrawer).toBeVisible()
    await assertNoHorizontalOverflow(page, '/#cart-drawer')
    await page.getByRole('button', { name: 'Close bag' }).click()

    await page.goto('/cart')
    await expect(page.getByRole('heading', { name: /Your Bag/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, '/cart')
    await saveShot(page, project, '04-cart.png')

    await page.goto('/checkout')
    await expect(page.getByRole('heading', { name: /Shipping & Payment/i })).toBeVisible()
    await assertNoHorizontalOverflow(page, '/checkout')
    await saveShot(page, project, '05-checkout.png')
  })

  test('renders account & dashboard pages cleanly without horizontal overflow', async ({
    browser,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name
    const viewport = testInfo.project.use.viewport ?? { width: 390, height: 844 }

    // Authenticated customer -> /account
    const custCtx = await browser.newContext({
      baseURL,
      viewport,
      storageState: readAuthFile('customer'),
    })
    const custPage = await custCtx.newPage()
    const gan = await queryTestState({ sku: 'QA-GAN-140' })
    expect(gan.variant).toBeTruthy()
    await custPage.goto('/account')
    await expect(custPage.getByRole('heading').first()).toBeVisible()
    await assertNoHorizontalOverflow(custPage, '/account')
    await saveShot(custPage, project, '06-account.png')
    await custCtx.close()

    // Authenticated super_admin -> /dashboard
    const admCtx = await browser.newContext({
      baseURL,
      viewport,
      storageState: readAuthFile('super_admin'),
    })
    const admPage = await admCtx.newPage()
    await admPage.goto('/dashboard')
    await expect(admPage.getByRole('heading').first()).toBeVisible()
    await assertNoHorizontalOverflow(admPage, '/dashboard')
    await saveShot(admPage, project, '07-dashboard.png')
    await admCtx.close()
  })
})
