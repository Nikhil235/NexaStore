import { describe, expect, it } from 'vitest'
import { indianPhoneSchema } from '@/lib/validation/schemas'
import { lookupIndianPincode } from '@/lib/commerce/pincode'
import { computeCheckoutTotals } from '@/lib/commerce/pricing'
import { generateTotpSecret, generateTotpToken, verifyTotpCode } from '@/lib/commerce/totp'

describe('QA Regressions', () => {
  it('QA-05: indianPhoneSchema normalizes spaces/hyphens from placeholder format', () => {
    expect(indianPhoneSchema.parse('+91 98801 55432')).toBe('+919880155432')
    expect(indianPhoneSchema.parse('98801 55432')).toBe('9880155432')
    expect(indianPhoneSchema.parse('+91-98801-55432')).toBe('+919880155432')
    expect(indianPhoneSchema.parse('+919880155432')).toBe('+919880155432')

    expect(indianPhoneSchema.safeParse('1234567890').success).toBe(false)
    expect(indianPhoneSchema.safeParse('98801').success).toBe(false)
  })

  it('QA-09: lookupIndianPincode covers previously unmapped prefixes and avoids Serviceable Town', () => {
    expect(lookupIndianPincode('560038')).toMatchObject({
      city: 'Bengaluru',
      state: 'Karnataka',
    })
    expect(lookupIndianPincode('231001')?.state).toBe('Uttar Pradesh')
    expect(lookupIndianPincode('613001')?.state).toBe('Tamil Nadu')
    expect(lookupIndianPincode('770001')?.state).toBe('Odisha')

    const unknownPrefix = lookupIndianPincode('910001')
    expect(unknownPrefix?.city).toBe('')
    expect(unknownPrefix?.city).not.toBe('Serviceable Town')
  })

  it('QA-02 & QA-10: computeCheckoutTotals caps gift card, store credit, netPayable, and dynamic shipping savings', () => {
    const splitTender = computeCheckoutTotals({
      grandTotal: 10000,
      discountTotal: 1000,
      shippingTotal: 0,
      shippingMethod: 'standard',
      standardShippingFee: 199,
      availableStoreCredit: 20000,
      applyStoreCredit: true,
      giftCardBalance: 3500,
    })

    expect(splitTender.giftCardApplied).toBe(3500)
    expect(splitTender.storeCreditApplied).toBe(6500)
    expect(splitTender.netPayable).toBe(0)
    expect(splitTender.shippingSavings).toBe(199)
    expect(splitTender.totalSavings).toBe(11199)

    const expressPaid = computeCheckoutTotals({
      grandTotal: 5349,
      discountTotal: 0,
      shippingTotal: 349,
      shippingMethod: 'express',
      standardShippingFee: 199,
      availableStoreCredit: 500,
      applyStoreCredit: false,
      giftCardBalance: 500,
    })

    expect(expressPaid.giftCardApplied).toBe(500)
    expect(expressPaid.storeCreditApplied).toBe(0)
    expect(expressPaid.netPayable).toBe(4849)
    expect(expressPaid.shippingSavings).toBe(0)
    expect(expressPaid.totalSavings).toBe(500)
  })

  it('QA-11: verifyTotpCode validates current 30s TOTP token and rejects bad codes', () => {
    const secret = generateTotpSecret()
    const now = Date.now()
    const validToken = generateTotpToken(secret, now)

    expect(verifyTotpCode(secret, validToken, now)).toBe(true)
    expect(verifyTotpCode(secret, '000000', now)).toBe(validToken === '000000')
    expect(verifyTotpCode(secret, '123', now)).toBe(false)
  })
})
