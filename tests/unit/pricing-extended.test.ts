import { describe, expect, it } from 'vitest'
import {
  calculateCheckoutPricing,
  computeCheckoutTotals,
  DEFAULT_STORE_PRICING_CONFIG,
  formatINR,
  type PricedLineInput,
} from '@/lib/commerce/pricing'

function makeItem(overrides: Partial<PricedLineInput> = {}): PricedLineInput {
  return {
    productId: 'prod-1',
    variantId: 'var-1',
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
    ...overrides,
  }
}

describe('Pricing extended rules (INR, compare-at, GST, shipping, COD)', () => {
  it('formats zero, small, lakh, and crore INR values cleanly', () => {
    expect(formatINR(0)).toBe('₹0')
    expect(formatINR(499)).toBe('₹499')
    expect(formatINR(2999)).toBe('₹2,999')
    expect(formatINR(125000)).toBe('₹1,25,000')
    expect(formatINR(12500000)).toBe('₹1,25,00,000')
    expect(formatINR(1499.5, true)).toBe('₹1,499.50')
    expect(formatINR(Number.NaN)).toBe('₹0')
  })

  it('calculates compare-at savings percentage accurately', () => {
    const compareAt = 15000
    const price = 12000
    const discountPct = Math.round(((compareAt - price) / compareAt) * 100)
    expect(discountPct).toBe(20)
  })

  it('splits GST into equal/rounded CGST + SGST for Karnataka intra-state orders across multiple items', () => {
    const quote = calculateCheckoutPricing({
      items: [
        makeItem({ variantId: 'v1', unitPrice: 1180, quantity: 2, gstRate: 18 }),
        makeItem({ variantId: 'v2', unitPrice: 525, quantity: 1, gstRate: 5 }),
      ],
      shippingState: 'Karnataka',
      pincode: '560038',
      shippingMethod: 'standard',
      paymentMethod: 'upi',
    })

    expect(quote.gstType).toBe('intra_state')
    expect(quote.igstTotal).toBe(0)
    expect(quote.cgstTotal).toBeGreaterThan(0)
    expect(quote.sgstTotal).toBeGreaterThan(0)
    expect(quote.taxTotal).toBeCloseTo(quote.cgstTotal + quote.sgstTotal, 2)
    expect(quote.taxableAmount + quote.taxTotal).toBeCloseTo(quote.subtotal, 2)
  })

  it('applies IGST (zero CGST/SGST) for inter-state orders like Maharashtra', () => {
    const quote = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 2360, quantity: 1, gstRate: 18 })],
      shippingState: 'Maharashtra',
      pincode: '400050',
    })

    expect(quote.gstType).toBe('inter_state')
    expect(quote.cgstTotal).toBe(0)
    expect(quote.sgstTotal).toBe(0)
    expect(quote.igstTotal).toBeCloseTo(360, 2)
    expect(quote.taxableAmount).toBeCloseTo(2000, 2)
  })

  it('enforces exact free-shipping threshold (₹2,998 vs ₹2,999) and express weight surcharges', () => {
    const belowThreshold = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 2998, quantity: 1 })],
      shippingMethod: 'standard',
      shippingState: 'Karnataka',
    })
    expect(belowThreshold.shippingTotal).toBe(DEFAULT_STORE_PRICING_CONFIG.standardShippingFee)
    expect(belowThreshold.freeShippingRemaining).toBe(1)

    const atThreshold = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 2999, quantity: 1 })],
      shippingMethod: 'standard',
      shippingState: 'Karnataka',
    })
    expect(atThreshold.shippingTotal).toBe(0)
    expect(atThreshold.freeShippingRemaining).toBe(0)

    const expressHeavy = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 3000, quantity: 2, weightGrams: 3200 })], // 6.4kg -> +2kg tier = +160
      shippingMethod: 'express',
      shippingState: 'Maharashtra',
    })
    expect(expressHeavy.shippingTotal).toBe(DEFAULT_STORE_PRICING_CONFIG.expressShippingFee + 160)
  })

  it('enforces COD min (₹499), max (₹25,000), COD-ineligible item flag, and ₹79 COD fee', () => {
    // 1. Below ₹499 minimum (300 + 149 std shipping = 449 < 499)
    const tooSmall = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 300, codEligible: true })],
      shippingMethod: 'standard',
      paymentMethod: 'cod',
    })
    expect(tooSmall.codEligibility.eligible).toBe(false)
    expect(tooSmall.codFee).toBe(0)

    // 2. Just eligible (600 >= 499)
    const eligible = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 600, codEligible: true })],
      shippingMethod: 'standard',
      paymentMethod: 'cod',
    })
    expect(eligible.codEligibility.eligible).toBe(true)
    expect(eligible.codFee).toBe(79)
    expect(eligible.grandTotal).toBe(600 + 149 + 79)

    // 3. Above ₹25,000 cap
    const overCap = calculateCheckoutPricing({
      items: [makeItem({ unitPrice: 25001, codEligible: true })],
      shippingMethod: 'standard',
      paymentMethod: 'cod',
    })
    expect(overCap.codEligibility.eligible).toBe(false)
    expect(overCap.codFee).toBe(0)

    // 4. Mixed cart tainted by a COD-ineligible item
    const mixedIneligible = calculateCheckoutPricing({
      items: [
        makeItem({ variantId: 'v-ok', unitPrice: 2000, codEligible: true }),
        makeItem({ variantId: 'v-flagship', unitPrice: 3000, codEligible: false }),
      ],
      paymentMethod: 'cod',
    })
    expect(mixedIneligible.codEligibility.eligible).toBe(false)
    expect(mixedIneligible.codFee).toBe(0)
  })

  it('caps gift card and store credit accurately in computeCheckoutTotals', () => {
    const totals = computeCheckoutTotals({
      grandTotal: 2500,
      discountTotal: 500,
      shippingTotal: 0,
      shippingMethod: 'standard',
      standardShippingFee: 149,
      availableStoreCredit: 2000,
      applyStoreCredit: true,
      giftCardBalance: 1500,
    })
    expect(totals.giftCardApplied).toBe(1500)
    expect(totals.storeCreditApplied).toBe(1000)
    expect(totals.netPayable).toBe(0)
    expect(totals.shippingSavings).toBe(149)
    expect(totals.totalSavings).toBe(3149)
  })
})
