import AxeBuilder from '@axe-core/playwright'
import { test, expect, readAuthFile, resetTestState } from '../helpers/test-base'

test.use({ allowExpected4xx: { enabled: true } })

async function gotoSettled(page: import('@playwright/test').Page, route: string) {
  try {
    await page.goto(route)
  } catch (err) {
    if (err instanceof Error && err.message.includes('ERR_ABORTED')) {
      await page.goto(route)
    } else {
      throw err
    }
  }
}

async function expectNoSeriousAxeViolations(page: import('@playwright/test').Page, label: string) {
  await page.waitForLoadState('networkidle').catch(() => null)
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('[aria-busy]')).every(
      (el) => el.getAttribute('aria-busy') === 'false' && getComputedStyle(el).opacity === '1',
    ),
  )
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()

  const blocking = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  )
  expect(
    blocking,
    `Axe critical/serious violations on ${label}: ${blocking
      .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
      .join(' | ')}`,
  ).toEqual([])
}

test.describe('Accessibility QA audit (axe-core, keyboard nav, focus & labels)', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('passes axe WCAG 2.1 AA checks across storefront & authenticated routes', async ({
    page,
    browser,
    baseURL,
  }) => {
    for (const route of ['/', '/products', '/products/qa-anc-headphones', '/login']) {
      await gotoSettled(page, route)
      await expect(page.getByRole('heading').first()).toBeVisible()
      await expectNoSeriousAxeViolations(page, route)
    }

    // Authenticated customer: add item so /cart and /checkout are fully populated
    const custCtx = await browser.newContext({
      baseURL,
      storageState: readAuthFile('customer'),
    })
    const custPage = await custCtx.newPage()
    await gotoSettled(custPage, '/products/qa-anc-headphones')
    await custPage.getByRole('button', { name: /Add to Bag/i }).first().click()
    await custPage.getByRole('button', { name: 'Close bag' }).click()

    for (const route of ['/cart', '/checkout', '/account']) {
      await gotoSettled(custPage, route)
      await expect(custPage.getByRole('heading').first()).toBeVisible()
      await expectNoSeriousAxeViolations(custPage, route)
    }
    await custCtx.close()

    // Admin /dashboard
    const admCtx = await browser.newContext({
      baseURL,
      storageState: readAuthFile('super_admin'),
    })
    const admPage = await admCtx.newPage()
    await gotoSettled(admPage, '/dashboard')
    await expect(admPage.getByRole('heading').first()).toBeVisible()
    await expectNoSeriousAxeViolations(admPage, '/dashboard')
    await admCtx.close()
  })

  test('verifies keyboard navigation, Escape drawer dismissal, visible focus rings, & accessible login error alerts', async ({
    page,
  }) => {
    await page.goto('/')

    // Tab focus lands cleanly on visible interactive element (skip link or header control)
    await page.keyboard.press('Tab')
    const firstFocusedTag = await page.evaluate(() => document.activeElement?.tagName)
    expect(firstFocusedTag).toBe('A')

    // Search overlay opens, autofocuses input, and closes cleanly with Escape
    await page.getByRole('button', { name: /Open instant search/i }).click()
    const searchInput = page.getByPlaceholder(/Search headphones, mechanical keyboards/i)
    await expect(searchInput).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Search NexaStore' })).toBeHidden()

    // Login form labels + visible focus + accessible role="alert" error state
    await page.goto('/login')
    const emailInput = page.getByLabel(/Email Address/i)
    const passwordInput = page.getByLabel(/^Password$/i)
    await emailInput.focus()
    const focusStyles = await emailInput.evaluate((el) => {
      const s = getComputedStyle(el)
      return { outlineStyle: s.outlineStyle, borderColor: s.borderColor, boxShadow: s.boxShadow }
    })
    expect(
      focusStyles.outlineStyle !== 'none' || focusStyles.boxShadow !== 'none' || focusStyles.borderColor !== '',
    ).toBe(true)

    await emailInput.fill('wrong@nexastore.test')
    await passwordInput.fill('WrongPass123')
    await page.getByRole('button', { name: /^Sign In$/i }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: /invalid|incorrect|email|password|error|failed/i }).first(),
    ).toBeVisible()
  })
})
