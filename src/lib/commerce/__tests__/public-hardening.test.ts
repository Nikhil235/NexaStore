import { afterEach, describe, expect, it } from 'vitest'
import { contactSchema, newsletterSchema } from '@/lib/validation/schemas'
import { checkRateLimit } from '../rate-limit'
import robots from '@/app/robots'

describe('Public forms spam/rate-limit hardening and SEO noindex guard', () => {
  const origAllowIndexing = process.env.ALLOW_SEARCH_INDEXING

  afterEach(() => {
    if (origAllowIndexing === undefined) {
      delete process.env.ALLOW_SEARCH_INDEXING
    } else {
      process.env.ALLOW_SEARCH_INDEXING = origAllowIndexing
    }
  })

  it('parses contact and newsletter honeypot fields safely', () => {
    const cleanContact = contactSchema.safeParse({
      name: 'Riya Kapoor',
      email: 'RIYA@EXAMPLE.IN',
      subject: 'Order Question',
      message: 'Please confirm GST invoice generation on my order.',
    })
    expect(cleanContact.success).toBe(true)
    if (cleanContact.success) {
      expect(cleanContact.data.email).toBe('riya@example.in')
      expect(cleanContact.data.website).toBe('')
    }

    const botNewsletter = newsletterSchema.safeParse({
      email: 'bot@example.com',
      website: 'https://spam.example.com',
    })
    expect(botNewsletter.success).toBe(true)
    if (botNewsletter.success) {
      expect(botNewsletter.data.website).toBe('https://spam.example.com')
    }
  })

  it('enforces per-key rate limits cleanly', () => {
    const key = `test-rl-${Date.now()}`
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true)
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true)
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false)
  })

  it('disables search-engine indexing in robots.txt unless ALLOW_SEARCH_INDEXING=true', () => {
    delete process.env.ALLOW_SEARCH_INDEXING
    const blocked = robots()
    expect(blocked.rules).toEqual([{ userAgent: '*', disallow: '/' }])
    expect(blocked.sitemap).toBeUndefined()

    process.env.ALLOW_SEARCH_INDEXING = 'true'
    const allowed = robots()
    expect(Array.isArray(allowed.rules)).toBe(true)
    expect(allowed.sitemap).toContain('/sitemap.xml')
  })
})
