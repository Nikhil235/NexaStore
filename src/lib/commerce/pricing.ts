export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Delhi',
  'Chandigarh',
  'Jammu and Kashmir',
  'Ladakh',
  'Puducherry',
  'Andaman and Nicobar Islands',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Lakshadweep',
] as const

export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe)
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export interface StorePricingConfig {
  warehouseState: string
  defaultGstRate: number
  freeShippingThreshold: number
  standardShippingFee: number
  expressShippingFee: number
  standardEtaDays: string
  expressEtaDays: string
  codEnabled: boolean
  codFee: number
  codMinOrder: number
  codMaxOrder: number
}

export const DEFAULT_STORE_PRICING_CONFIG: StorePricingConfig = {
  warehouseState: 'Karnataka',
  defaultGstRate: 18,
  freeShippingThreshold: 2999,
  standardShippingFee: 149,
  expressShippingFee: 349,
  standardEtaDays: '4–6 business days',
  expressEtaDays: '1–2 business days',
  codEnabled: true,
  codFee: 79,
  codMinOrder: 499,
  codMaxOrder: 25000,
}

export interface PricedLineInput {
  productId: string
  variantId: string
  categoryId?: string | null
  title: string
  variantTitle: string
  sku: string
  hsnCode: string
  gstRate: number
  unitPrice: number
  quantity: number
  weightGrams: number
  codEligible: boolean
  imageUrl?: string | null
}

export interface CouponCandidate {
  code: string
  type: 'percentage' | 'fixed'
  value: number
  maxDiscountAmount?: number | null
  minOrderAmount?: number | null
  maxUses?: number | null
  usedCount?: number | null
  startsAt?: string | null
  expiresAt?: string | null
  isActive?: boolean | null
  applicableCategoryIds?: string[]
  applicableProductIds?: string[]
}

export interface CouponEvaluationResult {
  valid: boolean
  code: string | null
  discountAmount: number
  eligibleItemIds: Set<string>
  reason?: string
}

export function evaluateCoupon(
  coupon: CouponCandidate | null | undefined,
  items: PricedLineInput[],
  now: Date = new Date(),
): CouponEvaluationResult {
  if (!coupon) {
    return { valid: false, code: null, discountAmount: 0, eligibleItemIds: new Set() }
  }
  if (coupon.isActive === false) {
    return { valid: false, code: coupon.code, discountAmount: 0, eligibleItemIds: new Set(), reason: 'This coupon is currently inactive.' }
  }
  if (coupon.startsAt && new Date(coupon.startsAt) > now) {
    return { valid: false, code: coupon.code, discountAmount: 0, eligibleItemIds: new Set(), reason: 'This coupon is not active yet.' }
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt) < now) {
    return { valid: false, code: coupon.code, discountAmount: 0, eligibleItemIds: new Set(), reason: 'This coupon has expired.' }
  }
  if (
    typeof coupon.maxUses === 'number' &&
    coupon.maxUses > 0 &&
    (coupon.usedCount ?? 0) >= coupon.maxUses
  ) {
    return { valid: false, code: coupon.code, discountAmount: 0, eligibleItemIds: new Set(), reason: 'This coupon has reached its redemption limit.' }
  }

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const minOrder = coupon.minOrderAmount ?? 0
  if (subtotal < minOrder) {
    return {
      valid: false,
      code: coupon.code,
      discountAmount: 0,
      eligibleItemIds: new Set(),
      reason: `Minimum order value of ${formatINR(minOrder)} is required for ${coupon.code}.`,
    }
  }

  const hasCatRestrictions = (coupon.applicableCategoryIds?.length ?? 0) > 0
  const hasProdRestrictions = (coupon.applicableProductIds?.length ?? 0) > 0

  const eligibleItems = items.filter((item) => {
    if (!hasCatRestrictions && !hasProdRestrictions) return true
    const matchesCat =
      hasCatRestrictions && item.categoryId
        ? coupon.applicableCategoryIds!.includes(item.categoryId)
        : false
    const matchesProd = hasProdRestrictions
      ? coupon.applicableProductIds!.includes(item.productId)
      : false
    return matchesCat || matchesProd
  })

  const eligibleSubtotal = eligibleItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  )

  if (eligibleSubtotal <= 0) {
    return {
      valid: false,
      code: coupon.code,
      discountAmount: 0,
      eligibleItemIds: new Set(),
      reason: `Coupon ${coupon.code} does not apply to the items currently in your cart.`,
    }
  }

  let discount = 0
  if (coupon.type === 'percentage') {
    discount = roundMoney((eligibleSubtotal * coupon.value) / 100)
    if (typeof coupon.maxDiscountAmount === 'number' && coupon.maxDiscountAmount > 0) {
      discount = Math.min(discount, coupon.maxDiscountAmount)
    }
  } else {
    discount = roundMoney(Math.min(coupon.value, eligibleSubtotal))
  }

  discount = Math.min(discount, eligibleSubtotal)

  return {
    valid: true,
    code: coupon.code.toUpperCase(),
    discountAmount: Math.round(discount),
    eligibleItemIds: new Set(eligibleItems.map((i) => i.variantId)),
  }
}

export interface PincodeServiceability {
  serviceable: boolean
  pincode: string
  zone: 'metro' | 'regional' | 'remote' | 'invalid'
  standardEta: string
  expressEta: string
  codAvailable: boolean
  carrier: string
  message: string
}

const METRO_PREFIXES = ['11', '40', '56', '60', '50', '70', '41', '38', '12']
const REMOTE_PREFIXES = ['79', '19', '74']

export function checkPincodeServiceability(
  pincode: string,
  config: StorePricingConfig = DEFAULT_STORE_PRICING_CONFIG,
): PincodeServiceability {
  const cleaned = pincode.trim()
  if (!/^[1-9][0-9]{5}$/.test(cleaned)) {
    return {
      serviceable: false,
      pincode: cleaned,
      zone: 'invalid',
      standardEta: '',
      expressEta: '',
      codAvailable: false,
      carrier: '',
      message: 'Please enter a valid 6-digit Indian pincode (e.g. 560038).',
    }
  }

  const prefix = cleaned.slice(0, 2)
  if (METRO_PREFIXES.includes(prefix)) {
    return {
      serviceable: true,
      pincode: cleaned,
      zone: 'metro',
      standardEta: '2–3 business days',
      expressEta: '1–2 business days',
      codAvailable: config.codEnabled,
      carrier: 'Delhivery Air / BlueDart',
      message: 'Metro express dispatch from Bengaluru studio available.',
    }
  }

  if (REMOTE_PREFIXES.includes(prefix)) {
    return {
      serviceable: true,
      pincode: cleaned,
      zone: 'remote',
      standardEta: '6–8 business days',
      expressEta: '3–4 business days',
      codAvailable: false,
      carrier: 'Shiprocket Insured Air',
      message: 'Serviceable via prepaid UPI/Card (COD unavailable for this pincode zone).',
    }
  }

  return {
    serviceable: true,
    pincode: cleaned,
    zone: 'regional',
    standardEta: config.standardEtaDays,
    expressEta: config.expressEtaDays,
    codAvailable: config.codEnabled,
    carrier: 'Delhivery Surface & Air',
    message: 'Standard & Express insured pan-India delivery available.',
  }
}

export interface PricedLineOutput extends PricedLineInput {
  grossLineTotal: number
  discountAmount: number
  netLineTotal: number
  taxableValue: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  taxAmount: number
}

export interface CheckoutQuoteResult {
  currency: 'INR'
  gstType: 'intra_state' | 'inter_state'
  subtotal: number
  discountTotal: number
  couponCode: string | null
  couponError?: string
  taxableAmount: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  taxTotal: number
  shippingTotal: number
  standardShippingFee: number
  freeShippingRemaining: number
  codEligibility: {
    eligible: boolean
    codFee: number
    reason?: string
  }
  codFee: number
  grandTotal: number
  totalWeightGrams: number
  items: PricedLineOutput[]
}

export function calculateCheckoutPricing(params: {
  items: PricedLineInput[]
  shippingState?: string | null
  pincode?: string | null
  shippingMethod?: 'standard' | 'express'
  paymentMethod?: 'upi' | 'card' | 'netbanking' | 'cod'
  coupon?: CouponCandidate | null
  config?: StorePricingConfig
  now?: Date
}): CheckoutQuoteResult {
  const config = params.config ?? DEFAULT_STORE_PRICING_CONFIG
  const shippingMethod = params.shippingMethod ?? 'standard'
  const paymentMethod = params.paymentMethod ?? 'upi'
  const items = params.items

  const subtotal = roundMoney(items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0))
  const totalWeightGrams = items.reduce((sum, i) => sum + (i.weightGrams || 300) * i.quantity, 0)

  const couponResult = evaluateCoupon(params.coupon, items, params.now)
  const discountTotal = couponResult.valid ? couponResult.discountAmount : 0

  const eligibleSubtotal = items
    .filter((i) => couponResult.eligibleItemIds.has(i.variantId))
    .reduce((sum, i) => sum + i.unitPrice * i.quantity, 0)

  const normalizedShippingState = (params.shippingState ?? config.warehouseState).trim().toLowerCase()
  const normalizedWarehouseState = config.warehouseState.trim().toLowerCase()
  const isIntraState = normalizedShippingState === normalizedWarehouseState

  let distributedDiscount = 0
  const pricedItems: PricedLineOutput[] = items.map((item, idx) => {
    const grossLineTotal = roundMoney(item.unitPrice * item.quantity)
    let itemDiscount = 0
    if (discountTotal > 0 && couponResult.eligibleItemIds.has(item.variantId) && eligibleSubtotal > 0) {
      const isLastEligible = items
        .slice(idx + 1)
        .every((next) => !couponResult.eligibleItemIds.has(next.variantId))
      if (isLastEligible) {
        itemDiscount = roundMoney(discountTotal - distributedDiscount)
      } else {
        itemDiscount = roundMoney((grossLineTotal / eligibleSubtotal) * discountTotal)
        distributedDiscount = roundMoney(distributedDiscount + itemDiscount)
      }
    }

    const netLineTotal = Math.max(0, roundMoney(grossLineTotal - itemDiscount))
    const rate = Number.isFinite(item.gstRate) ? item.gstRate : config.defaultGstRate
    const taxableValue = rate > 0 ? roundMoney(netLineTotal / (1 + rate / 100)) : netLineTotal
    const taxAmount = roundMoney(netLineTotal - taxableValue)
    const cgstAmount = isIntraState ? roundMoney(taxAmount / 2) : 0
    const sgstAmount = isIntraState ? roundMoney(taxAmount - cgstAmount) : 0
    const igstAmount = isIntraState ? 0 : taxAmount

    return {
      ...item,
      grossLineTotal,
      discountAmount: itemDiscount,
      netLineTotal,
      taxableValue,
      cgstAmount,
      sgstAmount,
      igstAmount,
      taxAmount,
    }
  })

  const netMerchandiseTotal = Math.max(0, roundMoney(subtotal - discountTotal))
  const taxableAmount = roundMoney(pricedItems.reduce((s, i) => s + i.taxableValue, 0))
  const cgstTotal = roundMoney(pricedItems.reduce((s, i) => s + i.cgstAmount, 0))
  const sgstTotal = roundMoney(pricedItems.reduce((s, i) => s + i.sgstAmount, 0))
  const igstTotal = roundMoney(pricedItems.reduce((s, i) => s + i.igstAmount, 0))
  const taxTotal = roundMoney(cgstTotal + sgstTotal + igstTotal)

  // Heavy parcel surcharge over 5kg for Express Air
  const extraWeightFee =
    shippingMethod === 'express' && totalWeightGrams > 5000
      ? Math.ceil((totalWeightGrams - 5000) / 1000) * 80
      : 0

  const shippingTotal =
    items.length === 0
      ? 0
      : shippingMethod === 'express'
        ? config.expressShippingFee + extraWeightFee
        : netMerchandiseTotal >= config.freeShippingThreshold
          ? 0
          : config.standardShippingFee

  const freeShippingRemaining = Math.max(0, config.freeShippingThreshold - netMerchandiseTotal)

  // COD Eligibility evaluation
  const payableBeforeCod = roundMoney(netMerchandiseTotal + shippingTotal)
  let codEligible = true
  let codReason: string | undefined

  if (!config.codEnabled) {
    codEligible = false
    codReason = 'Cash on Delivery is currently disabled.'
  } else if (items.some((i) => !i.codEligible)) {
    codEligible = false
    codReason = 'One or more flagship items in your bag require prepaid UPI, Card, or Netbanking.'
  } else if (payableBeforeCod < config.codMinOrder) {
    codEligible = false
    codReason = `COD is available for orders above ${formatINR(config.codMinOrder)}.`
  } else if (payableBeforeCod > config.codMaxOrder) {
    codEligible = false
    codReason = `COD is capped at ${formatINR(config.codMaxOrder)}. Please use UPI, Card, or Netbanking.`
  } else if (params.pincode) {
    const pinCheck = checkPincodeServiceability(params.pincode, config)
    if (pinCheck.serviceable && !pinCheck.codAvailable) {
      codEligible = false
      codReason = `COD is not available for pincode ${params.pincode}.`
    }
  }

  const codFee = paymentMethod === 'cod' && codEligible ? config.codFee : 0
  const grandTotal = roundMoney(payableBeforeCod + codFee)

  return {
    currency: 'INR',
    gstType: isIntraState ? 'intra_state' : 'inter_state',
    subtotal,
    discountTotal,
    couponCode: couponResult.valid ? couponResult.code : null,
    ...(couponResult.reason ? { couponError: couponResult.reason } : {}),
    taxableAmount,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    shippingTotal,
    standardShippingFee: config.standardShippingFee,
    freeShippingRemaining,
    codEligibility: {
      eligible: codEligible,
      codFee: config.codFee,
      ...(codReason ? { reason: codReason } : {}),
    },
    codFee,
    grandTotal,
    totalWeightGrams,
    items: pricedItems,
  }
}

export interface CheckoutTotalsBreakdown {
  giftCardApplied: number
  storeCreditApplied: number
  netPayable: number
  shippingSavings: number
  totalSavings: number
}

export function computeCheckoutTotals(params: {
  grandTotal: number
  discountTotal: number
  shippingTotal: number
  shippingMethod: 'standard' | 'express'
  standardShippingFee: number
  availableStoreCredit: number
  applyStoreCredit: boolean
  giftCardBalance: number
}): CheckoutTotalsBreakdown {
  const safeGrandTotal = Math.max(0, roundMoney(params.grandTotal))
  const safeDiscount = Math.max(0, roundMoney(params.discountTotal))
  const safeGiftBal = Math.max(0, roundMoney(params.giftCardBalance))
  const safeCreditBal = Math.max(0, roundMoney(params.availableStoreCredit))

  const giftCardApplied = Math.min(safeGiftBal, safeGrandTotal)
  const afterGiftCard = Math.max(0, roundMoney(safeGrandTotal - giftCardApplied))
  const storeCreditApplied = params.applyStoreCredit
    ? Math.min(safeCreditBal, afterGiftCard)
    : 0
  const netPayable = Math.max(0, roundMoney(afterGiftCard - storeCreditApplied))

  const shippingSavings =
    params.shippingMethod === 'standard' && params.shippingTotal === 0
      ? Math.max(0, roundMoney(params.standardShippingFee))
      : 0
  const totalSavings = roundMoney(
    safeDiscount + shippingSavings + giftCardApplied + storeCreditApplied,
  )

  return {
    giftCardApplied,
    storeCreditApplied,
    netPayable,
    shippingSavings,
    totalSavings,
  }
}
