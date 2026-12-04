import { describe, expect, it } from 'vitest'
import {
  calculateCheckoutPricing,
  evaluateCoupon,
  type CouponCandidate,
  type PricedLineInput,
} from '@/lib/commerce/pricing'

const audioItem: PricedLineInput = {
  productId: 'prod-audio-1',
  variantId: 'var-audio-1',
  categoryId: 'cat-audio',
  title: 'Kora Reference ANC Headphones',
  variantTitle: 'Obsidian Black',
  sku: 'QA-ANC-BLK',
  hsnCode: '8518',
  gstRate: 18,
  unitPrice: 12000,
  quantity: 1,
  weightGrams: 480,
  codEligible: true,
}

const chargerItem: PricedLineInput = {
  productId: 'prod-charger-1',
  variantId: 'var-charger-1',
  categoryId: 'cat-power',
  title: 'VoltCraft 140W GaN Charger',
  variantTitle: 'Obsidian Matte',
  sku: 'QA-GAN-140',
  hsnCode: '8504',
  gstRate: 18,
  unitPrice: 2000,
  quantity: 1,
  weightGrams: 320,
  codEligible: true,
}

describe('Coupon evaluation extended rules', () => {
  it('enforces percentage discount with maxDiscountAmount cap', () => {
    const coupon: CouponCandidate = {
      code: 'QA10PCT',
      type: 'percentage',
      value: 10,
      maxDiscountAmount: 1000,
      minOrderAmount: 1000,
      isActive: true,
    }
    const res = evaluateCoupon(coupon, [audioItem])
    expect(res.valid).toBe(true)
    expect(res.discountAmount).toBe(1000) // 10% of 12,000 = 1,200 capped at 1,000
  })

  it('caps fixed coupon to eligible subtotal and rejects below minOrderAmount', () => {
    const fixed: CouponCandidate = {
      code: 'QAFIXED500',
      type: 'fixed',
      value: 500,
      minOrderAmount: 1500,
      isActive: true,
    }
    expect(evaluateCoupon(fixed, [{ ...chargerItem, unitPrice: 1499 }]).valid).toBe(false)

    const valid = evaluateCoupon({ ...fixed, value: 3000 }, [chargerItem])
    expect(valid.valid).toBe(true)
    expect(valid.discountAmount).toBe(2000)
  })

  it('rejects expired, not-yet-started, inactive, and max-used coupons', () => {
    const now = new Date('2026-12-03T12:00:00.000Z')
    expect(
      evaluateCoupon(
        { code: 'EXPIRED', type: 'fixed', value: 100, expiresAt: '2026-12-02T23:59:59.000Z', isActive: true },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)

    expect(
      evaluateCoupon(
        { code: 'FUTURE', type: 'fixed', value: 100, startsAt: '2026-12-05T00:00:00.000Z', isActive: true },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)

    expect(
      evaluateCoupon(
        { code: 'LIMIT', type: 'fixed', value: 100, maxUses: 1, usedCount: 1, isActive: true },
        [audioItem],
        now,
      ).valid,
    ).toBe(false)

    expect(
      evaluateCoupon({ code: 'OFF', type: 'fixed', value: 100, isActive: false }, [audioItem], now)
        .valid,
    ).toBe(false)
  })

  it('enforces product-specific restriction on mixed carts and prorates discount only on eligible items', () => {
    const productCoupon: CouponCandidate = {
      code: 'QAPRODUCT',
      type: 'percentage',
      value: 15,
      applicableProductIds: ['prod-audio-1'],
      isActive: true,
    }

    // Ineligible cart
    const blocked = evaluateCoupon(productCoupon, [chargerItem])
    expect(blocked.valid).toBe(false)
    expect(blocked.discountAmount).toBe(0)

    // Mixed cart -> discount applied strictly on audioItem (15% of 12000 = 1800)
    const quote = calculateCheckoutPricing({
      items: [audioItem, chargerItem],
      coupon: productCoupon,
      shippingState: 'Karnataka',
    })
    expect(quote.couponCode).toBe('QAPRODUCT')
    expect(quote.discountTotal).toBe(1800)
    expect(quote.items[0].discountAmount).toBe(1800)
    expect(quote.items[1].discountAmount).toBe(0)
  })

  it('enforces category restriction and recalculates totals cleanly when coupon is removed', () => {
    const categoryCoupon: CouponCandidate = {
      code: 'QACATEGORY',
      type: 'percentage',
      value: 12,
      applicableCategoryIds: ['cat-audio'],
      isActive: true,
    }

    const withCoupon = calculateCheckoutPricing({
      items: [audioItem, chargerItem],
      coupon: categoryCoupon,
      shippingState: 'Maharashtra',
    })
    expect(withCoupon.discountTotal).toBe(1440) // 12% of 12000

    const removed = calculateCheckoutPricing({
      items: [audioItem, chargerItem],
      coupon: null,
      shippingState: 'Maharashtra',
    })
    expect(removed.couponCode).toBeNull()
    expect(removed.discountTotal).toBe(0)
    expect(removed.grandTotal).toBe(14000)
  })
})
