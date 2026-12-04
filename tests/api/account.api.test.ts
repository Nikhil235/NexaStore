import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { TEST_ADDRESSES, TEST_USERS } from '../fixtures/data'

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

import { GET as profileGet, PATCH as profilePatch } from '@/app/api/account/profile/route'
import { GET as addrGet, POST as addrPost, DELETE as addrDelete } from '@/app/api/account/addresses/route'

describe('Account API integration (/api/account/*)', () => {
  beforeEach(() => {
    env.reset()
    cookiesMock.clear()
  })

  it('rejects unauthenticated access with 401 and allows authenticated profile + address CRUD', async () => {
    await expectApiEnvelope(await profileGet(), 401, false)
    await expectApiEnvelope(await addrGet(), 401, false)

    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))

    const okProfile = await expectApiEnvelope(await profileGet(), 200, true)
    expect((okProfile.data as { user: { email: string } }).user.email).toBe(TEST_USERS.customer.email)

    const badPatch = await profilePatch(
      new Request('http://127.0.0.1/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A', gstin: 'INVALIDGSTIN' }),
      }),
    )
    await expectApiEnvelope(badPatch, 422, false)

    const goodPatch = await profilePatch(
      new Request('http://127.0.0.1/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Aarav Updated', phone: '9880155432', gstin: '29ABCDE1234F1Z5' }),
      }),
    )
    const patchedJson = await expectApiEnvelope(goodPatch, 200, true)
    expect((patchedJson.data as { user: { name: string } }).user.name).toBe('Aarav Updated')

    const addAddr = await addrPost(
      new Request('http://127.0.0.1/api/account/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(TEST_ADDRESSES.newDelhi),
      }),
    )
    const addJson = await expectApiEnvelope(addAddr, 201, true)
    expect((addJson.data as { addresses: unknown[] }).addresses.length).toBe(2)

    const badAddr = await addrPost(
      new Request('http://127.0.0.1/api/account/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...TEST_ADDRESSES.newDelhi, pincode: '000111' }),
      }),
    )
    await expectApiEnvelope(badAddr, 422, false)

    const delAddr = await addrDelete(
      new Request('http://127.0.0.1/api/account/addresses?id=addr_qa_1', { method: 'DELETE' }),
    )
    await expectApiEnvelope(delAddr, 200, true)
  })
})
