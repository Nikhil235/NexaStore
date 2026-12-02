import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STORE_PRICING_CONFIG,
  calculateCheckoutPricing,
  checkPincodeServiceability,
  formatINR,
  type PricedLineInput,
} from '../pricing'

const sampleItem = (overrides: Partial<PricedLineInput> = {}): PricedLineInput => ({
  productId: 'prod-1',
  variantId: 'var-1',
  categoryId: 'cat-audio',
  title: 'Kora Reference ANC Headphones',
  variantTitle: 'Obsidian Black / Standard',
  sku: 'KORA-ANC-BLK',
  hsnCode: '8518',
  gstRate: 18,
  unitPrice: 18999,
  quantity: 1,
  weightGrams: 480,
  codEligible: true,
  ...overrides,
})

describe('Pricing, GST, Shipping & COD rules', () => {
  it('formats INR currency cleanly', () => {
    expect(formatINR(18999)).toBe('₹18,999')
    expect(formatINR(1299.5, true)).toBe('₹1,299.50')
  })

  it('splits GST into CGST + SGST for intra-state (Karnataka) orders', () => {
    const quote = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 11800, gstRate: 18 })],
      shippingState: 'Karnataka',
      pincode: '560038',
      shippingMethod: 'standard',
      paymentMethod: 'upi',
      config: DEFAULT_STORE_PRICING_CONFIG,
    })

    expect(quote.gstType).toBe('intra_state')
    expect(quote.taxableAmount).toBe(10000)
    expect(quote.cgstTotal).toBe(900)
    expect(quote.sgstTotal).toBe(900)
    expect(quote.igstTotal).toBe(0)
    expect(quote.taxTotal).toBe(1800)
    expect(quote.shippingTotal).toBe(0)
    expect(quote.grandTotal).toBe(11800)
  })

  it('applies IGST for inter-state (Maharashtra) orders', () => {
    const quote = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 11800, gstRate: 18 })],
      shippingState: 'Maharashtra',
      pincode: '400050',
      shippingMethod: 'standard',
      paymentMethod: 'upi',
    })

    expect(quote.gstType).toBe('inter_state')
    expect(quote.cgstTotal).toBe(0)
    expect(quote.sgstTotal).toBe(0)
    expect(quote.igstTotal).toBe(1800)
  })

  it('charges standard shipping below free threshold and calculates express weight surcharge above 5kg', () => {
    const belowThreshold = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 2499, weightGrams: 500 })],
      shippingMethod: 'standard',
    })
    expect(belowThreshold.shippingTotal).toBe(149)
    expect(belowThreshold.freeShippingRemaining).toBe(500)

    const heavyExpress = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 10000, quantity: 3, weightGrams: 2200 })], // 6600g => +2kg => +160
      shippingMethod: 'express',
    })
    expect(heavyExpress.shippingTotal).toBe(349 + 160)
  })

  it('enforces COD eligibility rules (min/max, item flag, remote pincode) and adds COD fee', () => {
    const validCod = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 5000 })],
      pincode: '560038',
      paymentMethod: 'cod',
    })
    expect(validCod.codEligibility.eligible).toBe(true)
    expect(validCod.codFee).toBe(79)
    expect(validCod.grandTotal).toBe(5079)

    const tooExpensive = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 27999 })],
      pincode: '560038',
      paymentMethod: 'cod',
    })
    expect(tooExpensive.codEligibility.eligible).toBe(false)
    expect(tooExpensive.codFee).toBe(0)

    const nonCodItem = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 5000, codEligible: false })],
      pincode: '560038',
      paymentMethod: 'cod',
    })
    expect(nonCodItem.codEligibility.eligible).toBe(false)

    const remotePin = calculateCheckoutPricing({
      items: [sampleItem({ unitPrice: 5000 })],
      pincode: '795001',
      paymentMethod: 'cod',
    })
    expect(remotePin.codEligibility.eligible).toBe(false)
  })

  it('validates Indian pincodes and classifies serviceability zones', () => {
    expect(checkPincodeServiceability('123').serviceable).toBe(false)
    expect(checkPincodeServiceability('056001').serviceable).toBe(false)
    expect(checkPincodeServiceability('560038').zone).toBe('metro')
    expect(checkPincodeServiceability('795001')).toMatchObject({
      serviceable: true,
      zone: 'remote',
      codAvailable: false,
    })
    expect(checkPincodeServiceability('302001')).toMatchObject({
      serviceable: true,
      zone: 'regional',
      codAvailable: true,
    })
  })
})
