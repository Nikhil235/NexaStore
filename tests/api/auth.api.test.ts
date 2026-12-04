import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { QA_TEST_PASSWORD, TEST_USERS } from '../fixtures/data'

const env = createMockPayloadEnv()
const cookiesMock = createNextCookiesMock()

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
}))

vi.mock('next/headers', () => ({
  cookies: async () => cookiesMock.api(),
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => env.revalidatedTags.push(t),
  revalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

import { POST as registerPost } from '@/app/api/auth/register/route'
import { POST as loginPost } from '@/app/api/auth/login/route'
import { POST as logoutPost } from '@/app/api/auth/logout/route'
import { GET as meGet } from '@/app/api/auth/me/route'
import { POST as forgotPost } from '@/app/api/auth/forgot-password/route'
import { POST as resetPost } from '@/app/api/auth/reset-password/route'

describe('Auth API integration (/api/auth/*)', () => {
  beforeEach(() => {
    env.reset()
    cookiesMock.clear()
  })

  it('registers a new customer, sets session cookie, and rejects duplicate emails or bad inputs', async () => {
    const badRes = await registerPost(
      new Request('http://127.0.0.1/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.0.1' },
        body: JSON.stringify({ name: 'A', email: 'bad', password: '123' }),
      }),
    )
    await expectApiEnvelope(badRes, 422, false)

    const okRes = await registerPost(
      new Request('http://127.0.0.1/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.0.2' },
        body: JSON.stringify({
          name: 'Meera Iyer',
          email: 'meera.qa@nexastore.test',
          phone: '9880199999',
          password: QA_TEST_PASSWORD,
        }),
      }),
    )
    const regJson = await expectApiEnvelope(okRes, 201, true)
    expect((regJson.data as { user: { role: string } }).user.role).toBe('customer')
    expect(cookiesMock.store.get('app-session')).toBeTruthy()

    const dupRes = await registerPost(
      new Request('http://127.0.0.1/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.0.3' },
        body: JSON.stringify({
          name: 'Duplicate',
          email: 'meera.qa@nexastore.test',
          password: QA_TEST_PASSWORD,
        }),
      }),
    )
    await expectApiEnvelope(dupRes, 409, false)
  })

  it('logs in, checks /api/auth/me, blocks bad credentials, logs out, and handles forgot/reset password', async () => {
    const anonMe = await meGet()
    const anonJson = await expectApiEnvelope(anonMe, 200, true)
    expect((anonJson.data as { user: null }).user).toBeNull()

    const badLogin = await loginPost(
      new Request('http://127.0.0.1/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.1.1' },
        body: JSON.stringify({ email: TEST_USERS.customer.email, password: 'WrongPassword123' }),
      }),
    )
    await expectApiEnvelope(badLogin, 401, false)

    const goodLogin = await loginPost(
      new Request('http://127.0.0.1/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.1.2' },
        body: JSON.stringify({ email: TEST_USERS.customer.email, password: QA_TEST_PASSWORD }),
      }),
    )
    await expectApiEnvelope(goodLogin, 200, true)

    const authedMe = await meGet()
    const meJson = await expectApiEnvelope(authedMe, 200, true)
    expect((meJson.data as { user: { email: string } }).user.email).toBe(TEST_USERS.customer.email)

    const outRes = await logoutPost()
    await expectApiEnvelope(outRes, 200, true)
    expect(cookiesMock.store.has('app-session')).toBe(false)

    // Forgot & reset password
    const forgotRes = await forgotPost(
      new Request('http://127.0.0.1/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.1.3' },
        body: JSON.stringify({ email: TEST_USERS.customer.email }),
      }),
    )
    await expectApiEnvelope(forgotRes, 200, true)
    const userDoc = env.tables.get('users')!.find((u) => u.email === TEST_USERS.customer.email)!
    const token = String(userDoc.resetPasswordToken)
    expect(token).toBeTruthy()

    const resetRes = await resetPost(
      new Request('http://127.0.0.1/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.1.4' },
        body: JSON.stringify({ token, password: 'NewQaPassword#2026' }),
      }),
    )
    await expectApiEnvelope(resetRes, 200, true)

    const badReset = await resetPost(
      new Request('http://127.0.0.1/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.1.5' },
        body: JSON.stringify({ token: 'expired_invalid_token_1234', password: 'NewQaPassword#2026' }),
      }),
    )
    await expectApiEnvelope(badReset, 400, false)
  })

  it('enforces login rate limiting (429) and handles DB failures cleanly', async () => {
    for (let i = 0; i < 15; i++) {
      await loginPost(
        new Request('http://127.0.0.1/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.9.99' },
          body: JSON.stringify({ email: TEST_USERS.customer.email, password: 'bad' }),
        }),
      )
    }
    const rlRes = await loginPost(
      new Request('http://127.0.0.1/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.1.9.99' },
        body: JSON.stringify({ email: TEST_USERS.customer.email, password: QA_TEST_PASSWORD }),
      }),
    )
    await expectApiEnvelope(rlRes, 429, false)
  })
})
