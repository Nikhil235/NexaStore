import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderEmailVerificationEmail } from '../email-templates'
import {
  createEmailVerificationToken,
  verifyEmailVerificationToken,
} from '../email-verification'

describe('Email verification tokens & template rendering', () => {
  const originalSecret = process.env.PAYLOAD_SECRET

  beforeEach(() => {
    process.env.PAYLOAD_SECRET = 'test-verification-secret-key-32-chars'
  })

  it('creates and verifies signed verification tokens and rejects tampered or expired tokens', () => {
    const token = createEmailVerificationToken({
      userId: 'user-123',
      email: 'Buyer@Example.in ',
      ttlHours: 24,
    })

    const valid = verifyEmailVerificationToken(token)
    expect(valid).toEqual({
      valid: true,
      userId: 'user-123',
      email: 'buyer@example.in',
    })

    // Tampered payload fails HMAC verification
    const [payloadPart, sigPart] = token.split('.')
    const tamperedPayload = `${payloadPart.slice(0, -1)}${payloadPart.endsWith('A') ? 'B' : 'A'}`
    const tampered = verifyEmailVerificationToken(`${tamperedPayload}.${sigPart}`)
    expect(tampered.valid).toBe(false)

    // Expired token is rejected
    const expiredToken = createEmailVerificationToken({
      userId: 'user-123',
      email: 'buyer@example.in',
      ttlHours: -1,
    })
    const expired = verifyEmailVerificationToken(expiredToken)
    expect(expired.valid).toBe(false)
    if (!expired.valid) {
      expect(expired.reason).toMatch(/expired/i)
    }

    process.env.PAYLOAD_SECRET = originalSecret
  })

  it('renders accessible branded verification email with link, expiry & HTML escaping', () => {
    const rendered = renderEmailVerificationEmail({
      verifyUrl: 'https://shop.nexastore.in/verify-email?token=abc.def',
      expiresInHours: 24,
      store: {
        storeName: 'NexaStore & <Studio>',
        supportEmail: 'concierge@nexastore.in',
        supportPhone: '+91 80 4123 9800',
      },
    })

    expect(rendered.subject).toContain('Verify your email')
    expect(rendered.html).toContain('NexaStore &amp; &lt;Studio&gt;')
    expect(rendered.html).toContain('24 hours')
    expect(rendered.html).toContain('https://shop.nexastore.in/verify-email?token=abc.def')
    expect(rendered.html).toContain('concierge@nexastore.in')
    expect(rendered.text).toContain('https://shop.nexastore.in/verify-email?token=abc.def')
  })
})
