import fs from 'node:fs'
import path from 'node:path'
import { test as setup, expect } from '@playwright/test'
import { QA_TEST_PASSWORD, TEST_USERS } from '../fixtures/data'
import { AUTH_STATE_PATHS } from '../helpers/test-base'

const ROLES: Array<keyof typeof AUTH_STATE_PATHS> = [
  'customer',
  'customer2',
  'support_agent',
  'inventory_manager',
  'admin',
  'super_admin',
]

setup('authenticate all RBAC roles for E2E projects', async ({ browser, baseURL }) => {
  fs.mkdirSync(path.dirname(AUTH_STATE_PATHS.customer), { recursive: true })

  for (const roleKey of ROLES) {
    const context = await browser.newContext({ baseURL })
    const user = TEST_USERS[roleKey]
    const loginRes = await context.request.post('/api/auth/login', {
      data: { email: user.email, password: QA_TEST_PASSWORD },
    })
    expect(loginRes.ok(), `Failed login for ${user.email}: ${loginRes.status()}`).toBe(true)
    const meRes = await context.request.get('/api/auth/me')
    const meJson = (await meRes.json()) as { success: boolean; data?: { user?: { role?: string } } }
    expect(meJson.success).toBe(true)
    expect(meJson.data?.user?.role).toBe(user.role)

    await context.storageState({ path: AUTH_STATE_PATHS[roleKey] })
    await context.close()
  }
})
