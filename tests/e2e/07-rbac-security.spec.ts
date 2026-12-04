import { test, expect, readAuthFile, resetTestState } from '../helpers/test-base'

test.use({ allowExpected4xx: { enabled: true } })

test.describe('Journey 7: RBAC security matrix across guest and all 5 roles', () => {
  test.beforeEach(async () => {
    await resetTestState()
  })

  test('blocks guest and customer from /dashboard UI and admin APIs', async ({
    browser,
    baseURL,
  }) => {
    // 1. Guest -> /dashboard redirects to /login & admin APIs return 403
    const guestCtx = await browser.newContext({ baseURL })
    const guestPage = await guestCtx.newPage()
    await guestPage.goto('/dashboard')
    await expect(guestPage).toHaveURL(/\/login/)
    expect((await guestCtx.request.get('/api/admin/products')).status()).toBe(403)
    expect((await guestCtx.request.get('/api/admin/orders')).status()).toBe(403)
    await guestCtx.close()

    // 2. Customer -> /dashboard redirects with staff_required & admin APIs return 403
    const custCtx = await browser.newContext({ baseURL, storageState: readAuthFile('customer') })
    const custPage = await custCtx.newPage()
    await custPage.goto('/dashboard')
    await expect(custPage).toHaveURL(/\/login\?error=staff_required/)
    expect((await custCtx.request.get('/api/admin/products')).status()).toBe(403)
    expect((await custCtx.request.get('/api/admin/orders')).status()).toBe(403)
    expect((await custCtx.request.get('/api/admin/settings')).status()).toBe(403)
    expect((await custCtx.request.get('/api/admin/audit-logs')).status()).toBe(403)
    await custCtx.close()
  })

  test('enforces permitted vs restricted modules for support_agent & inventory_manager', async ({
    browser,
    baseURL,
  }) => {
    // Support Agent: permitted (orders, customers, reviews), denied (products, settings, audit-logs)
    const supCtx = await browser.newContext({ baseURL, storageState: readAuthFile('support_agent') })
    const supPage = await supCtx.newPage()
    await supPage.goto('/dashboard/orders')
    await expect(supPage.getByRole('heading', { name: /Orders/i })).toBeVisible()
    await supPage.goto('/dashboard/products')
    await expect(supPage.getByText(/Access Restricted|Permission/i).first()).toBeVisible()
    expect((await supCtx.request.get('/api/admin/orders')).status()).toBe(200)
    expect((await supCtx.request.get('/api/admin/customers')).status()).toBe(200)
    expect((await supCtx.request.get('/api/admin/reviews')).status()).toBe(200)
    expect((await supCtx.request.get('/api/admin/products')).status()).toBe(403)
    expect((await supCtx.request.get('/api/admin/settings')).status()).toBe(403)
    expect((await supCtx.request.get('/api/admin/audit-logs')).status()).toBe(403)
    await supCtx.close()

    // Inventory Manager: permitted (products, inventory, orders read), denied (coupons, settings, audit-logs)
    const invCtx = await browser.newContext({ baseURL, storageState: readAuthFile('inventory_manager') })
    const invPage = await invCtx.newPage()
    await invPage.goto('/dashboard/inventory')
    await expect(invPage.getByRole('heading', { name: /Inventory/i })).toBeVisible()
    await invPage.goto('/dashboard/settings')
    await expect(invPage.getByText(/Access Restricted|Permission/i).first()).toBeVisible()
    expect((await invCtx.request.get('/api/admin/products')).status()).toBe(200)
    expect((await invCtx.request.get('/api/admin/inventory')).status()).toBe(200)
    expect((await invCtx.request.get('/api/admin/orders')).status()).toBe(200)
    expect((await invCtx.request.get('/api/admin/coupons')).status()).toBe(403)
    expect((await invCtx.request.get('/api/admin/settings')).status()).toBe(403)
    await invCtx.close()
  })

  test('enforces permitted vs restricted modules for admin & super_admin', async ({
    browser,
    baseURL,
  }) => {
    // Admin: permitted all modules except roles:assign
    const admCtx = await browser.newContext({ baseURL, storageState: readAuthFile('admin') })
    expect((await admCtx.request.get('/api/admin/settings')).status()).toBe(200)
    expect((await admCtx.request.get('/api/admin/audit-logs')).status()).toBe(200)
    const custList = (await (await admCtx.request.get('/api/admin/customers?q=qa.customer2')).json()) as {
      data?: { customers?: Array<{ id: string }> }
    }
    const cust2Id = custList.data?.customers?.[0]?.id ?? ''
    if (cust2Id) {
      const roleAttempt = await admCtx.request.patch('/api/admin/customers', {
        data: { id: cust2Id, role: 'support_agent' },
      })
      expect(roleAttempt.status()).toBe(403)
    }
    await admCtx.close()

    // Super Admin: all modules + role assignment allowed
    const saCtx = await browser.newContext({ baseURL, storageState: readAuthFile('super_admin') })
    const saPage = await saCtx.newPage()
    await saPage.goto('/dashboard/audit-logs')
    await expect(saPage.getByRole('heading', { name: /Audit Trail/i })).toBeVisible()
    expect((await saCtx.request.get('/api/admin/settings')).status()).toBe(200)
    if (cust2Id) {
      const roleAssign = await saCtx.request.patch('/api/admin/customers', {
        data: { id: cust2Id, role: 'support_agent' },
      })
      expect(roleAssign.status()).toBe(200)
    }
    await saCtx.close()
  })
})
