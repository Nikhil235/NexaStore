import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv, createNextCookiesMock } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'
import { TEST_USERS } from '../fixtures/data'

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

import { GET as reviewsGet, POST as reviewsPost } from '@/app/api/reviews/route'
import { GET as wishlistGet, POST as wishlistPost } from '@/app/api/wishlist/route'
import { POST as contactPost } from '@/app/api/contact/route'
import { POST as newsletterPost } from '@/app/api/newsletter/route'

describe('Reviews, Wishlist, Contact & Newsletter API integration', () => {
  beforeEach(() => {
    env.reset()
    cookiesMock.clear()
  })

  it('requires auth for reviews POST & wishlist toggle, prevents duplicate reviews', async () => {
    await expectApiEnvelope(
      await reviewsPost(
        new Request('http://127.0.0.1/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId: 'prod_qa-anc-headphones', rating: 5, title: 'Great', body: 'Very comfortable fit and clear ANC.' }),
        }),
      ),
      401,
      false,
    )

    cookiesMock.setCookie('app-session', env.tokenForUser(TEST_USERS.customer.email))

    const okReview = await reviewsPost(
      new Request('http://127.0.0.1/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'prod_qa-anc-headphones', rating: 5, title: 'Solid build', body: 'Sturdy aluminum yokes and crisp USB-C DAC audio.' }),
      }),
    )
    await expectApiEnvelope(okReview, 201, true)

    const dupReview = await reviewsPost(
      new Request('http://127.0.0.1/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'prod_qa-anc-headphones', rating: 4, title: 'Second review', body: 'Should be blocked as duplicate.' }),
      }),
    )
    await expectApiEnvelope(dupReview, 409, false)

    await expectApiEnvelope(
      await reviewsGet(new Request('http://127.0.0.1/api/reviews?productId=prod_qa-anc-headphones')),
      200,
      true,
    )

    // Wishlist toggle
    const added = await expectApiEnvelope(
      await wishlistPost(
        new Request('http://127.0.0.1/api/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId: 'prod_qa-anc-headphones' }),
        }),
      ),
      200,
      true,
    )
    expect((added.data as { added: boolean }).added).toBe(true)

    const fetched = await expectApiEnvelope(await wishlistGet(), 200, true)
    expect((fetched.data as { wishlistIds: string[] }).wishlistIds).toContain('prod_qa-anc-headphones')
  })

  it('validates contact & newsletter forms, ignores honeypot bots, and enforces rate limit', async () => {
    const badContact = await contactPost(
      new Request('http://127.0.0.1/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.0.1' },
        body: JSON.stringify({ name: 'A', email: 'bad', subject: 'Hi', message: 'short' }),
      }),
    )
    await expectApiEnvelope(badContact, 422, false)

    // Honeypot bot does NOT persist
    const botRes = await contactPost(
      new Request('http://127.0.0.1/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.0.2' },
        body: JSON.stringify({
          name: 'Bot',
          email: 'bot@example.com',
          subject: 'Spam offer',
          message: 'Buy cheap SEO backlinks now',
          website: 'http://spam.example',
        }),
      }),
    )
    await expectApiEnvelope(botRes, 200, true)
    expect(env.tables.get('contact-inquiries') ?? []).toHaveLength(0)

    const validContact = await contactPost(
      new Request('http://127.0.0.1/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.0.3' },
        body: JSON.stringify({
          name: 'Aarav Kulkarni',
          email: TEST_USERS.customer.email,
          subject: 'GST invoice query',
          message: 'Please share the GST invoice PDF for my recent order.',
        }),
      }),
    )
    await expectApiEnvelope(validContact, 201, true)
    expect(env.tables.get('contact-inquiries')).toHaveLength(1)

    const sub1 = await newsletterPost(
      new Request('http://127.0.0.1/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.0.4' },
        body: JSON.stringify({ email: 'dispatch@nexastore.test' }),
      }),
    )
    await expectApiEnvelope(sub1, 201, true)

    // Duplicate email handles idempotently (200, still 1 DB row)
    const sub2 = await newsletterPost(
      new Request('http://127.0.0.1/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.0.5' },
        body: JSON.stringify({ email: 'dispatch@nexastore.test' }),
      }),
    )
    await expectApiEnvelope(sub2, 200, true)
    expect(env.tables.get('newsletter-subscribers')).toHaveLength(1)

    // Rate limit on contact (>8 requests from same IP)
    for (let i = 0; i < 8; i++) {
      await contactPost(
        new Request('http://127.0.0.1/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.9.9' },
          body: JSON.stringify({ name: 'Rate', email: 'r@example.com', subject: 'Test', message: 'Testing rate limit body length.' }),
        }),
      )
    }
    const rl = await contactPost(
      new Request('http://127.0.0.1/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.7.9.9' },
        body: JSON.stringify({ name: 'Rate', email: 'r@example.com', subject: 'Test', message: 'Testing rate limit body length.' }),
      }),
    )
    await expectApiEnvelope(rl, 429, false)
  })
})
