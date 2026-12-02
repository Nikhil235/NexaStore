import { describe, expect, it } from 'vitest'
import {
  calculateCheckoutPricing,
  evaluateCoupon,
  type CouponCandidate,
  type PricedLineInput,
} from '../pricing'

const audioItem: PricedLineInput = {
  productId: 'prod-audio',
  variantId: 'var-audio',
  categoryId: 'cat-audio',
  title: 'Kora Reference',
  variantTitle: 'Black',
  sku: 'KORA-1',
  hsnCode: '8518',
  gstRate: 18,
  unitPrice: 10000,
  quantity: 1,
  weightGrams: 400,
  codEligible: true,
}

const deskItem: PricedLineInput = {
  productId: 'prod-desk',
  variantId: 'var-desk',
  categoryId: 'cat-desk',
  title: 'Monolith M75',
  variantTitle: 'Stone',
  sku: 'MONO-1',
  hsnCode: '8471',
  gstRate: 18,
  unitPrice: 10000,
  quantity: 1,
  weightGrams: 1500,
  codEligible: true,
}

const now = new Date('2026-06-01T10:00:00Z')

describe('Coupon evaluation & allocation', () => {
  it('applies percentage coupon with maxDiscountAmount cap', () => {
    const coupon: CouponCandidate = {
      code: 'NEXA10',
      type: 'percentage',
      value: 10,
      maxDiscountAmount: 1500,
      minOrderAmount: 2999,
      isActive: true,
    }
    const res = evaluateCoupon(coupon, [audioItem, deskItem], now)
    expect(res.valid).toBe(true)
    expect(res.discountAmount).toBe(1500)
    expect(res.code).toBe('NEXA10')
  })

  it('caps fixed-amount coupon at eligible subtotal', () => {
    const coupon: CouponCandidate = {
      code: 'WELCOME500',
      type: 'fixed',
      value: 500,
      minOrderAmount: 200,
      isActive: true,
    }
    const cheapItem = { ...deskItem, unitPrice: 300 }
    const res = evaluateCoupon(coupon, [cheapItem], now)
    expect(res.valid).toBe(true)
    expect(res.discountAmount).toBe(300)
  })

  it('rejects inactive, future, expired, max-used, and below-min-order coupons', () => {
    expect(
      evaluateCoupon({ code: 'OFF', type: 'fixed', value: 100, isActive: false }, [audioItem], now)
        .valid,
    ).toBe(false)

    expect(
      evaluateCoupon(
        { code: 'SOON', type: 'fixed', value: 100, startsAt: '2026-07-01T00:00:00Z' },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)

    expect(
      evaluateCoupon(
        { code: 'OLD', type: 'fixed', value: 100, expiresAt: '2026-05-01T00:00:00Z' },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)

    expect(
      evaluateCoupon(
        { code: 'USED', type: 'fixed', value: 100, maxUses: 5, usedCount: 5 },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)

    expect(
      evaluateCoupon(
        { code: 'MIN', type: 'fixed', value: 500, minOrderAmount: 15000 },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)
  })

  it('restricts category-scoped coupons to matching items only and allocates discount accurately', () => {
    const audioOnlyCoupon: CouponCandidate = {
      code: 'AUDIO15',
      type: 'percentage',
      value: 15,
      applicableCategoryIds: ['cat-audio'],
      isActive: true,
    }

    const noMatch = evaluateCoupon(audioOnlyCoupon, [deskItem], now)
    expect(noMatch.valid).toBe(false)

    const quote = calculateCheckoutPricing({
      items: [audioItem, deskItem],
      coupon: audioOnlyCoupon,
      shippingState: 'Karnataka',
      now,
    })
    expect(quote.discountTotal).toBe(1500)
    expect(quote.items[0].discountAmount).toBe(1500)
    expect(quote.items[0].netLineTotal).toBe(8500)
    expect(quote.items[1].discountAmount).toBe(0)
    expect(quote.items[1].netLineTotal).toBe(10000)
  })
})
