import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/lib/payload', () => ({
  findBySlug: vi.fn(),
  getPayloadClient: vi.fn(),
}))

import { createCodOtpChallenge, verifyCodOtpChallenge } from '../cod-otp'
import { executeGatewayRefund } from '../payments'
import { buildGstInvoicePdfBuffer } from '../pdf-invoice'
import { lookupIndianPincode } from '../pincode'
import { checkRateLimitAsync } from '../rate-limit'
import { buildOtpAuthUri, generateTotpSecret, generateTotpToken, verifyTotpCode } from '../totp'

describe('Indian Ecommerce Phase 1-3 Growth & Operations Suite', () => {
  const originalFetch = global.fetch
  const origRzpKey = process.env.RAZORPAY_KEY_ID
  const origRzpSecret = process.env.RAZORPAY_KEY_SECRET

  afterEach(() => {
    global.fetch = originalFetch
    if (origRzpKey === undefined) delete process.env.RAZORPAY_KEY_ID
    else process.env.RAZORPAY_KEY_ID = origRzpKey
    if (origRzpSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET
    else process.env.RAZORPAY_KEY_SECRET = origRzpSecret
  })

  it('resolves major metro, regional, remote, and invalid Indian pincodes', () => {
    expect(lookupIndianPincode('560038')).toEqual({
      pincode: '560038',
      city: 'Bengaluru',
      state: 'Karnataka',
      zone: 'metro',
    })
    expect(lookupIndianPincode('400013')).toEqual({
      pincode: '400013',
      city: 'Mumbai',
      state: 'Maharashtra',
      zone: 'metro',
    })
    expect(lookupIndianPincode('110001')).toEqual({
      pincode: '110001',
      city: 'New Delhi',
      state: 'Delhi',
      zone: 'metro',
    })
    expect(lookupIndianPincode('781001')?.zone).toBe('remote')
    expect(lookupIndianPincode('000012')).toBeNull()
  })

  it('generates valid spec-compliant PDF 1.4 GST Tax Invoices and Credit Notes', () => {
    const sampleOrder = {
      orderNumber: 'NX-2026-000105',
      invoiceNumber: 'NX-INV-2026-000105',
      creditNoteNumber: 'NX-CN-2026-000105',
      placedAt: '2026-12-02T05:00:00.000Z',
      email: 'aarav.sharma@example.in',
      phone: '+91 98801 55432',
      buyerGstin: '29ABCDE1234F1Z5',
      paymentMethod: 'upi',
      paymentStatus: 'paid',
      gstType: 'intra_state',
      subtotal: 18999,
      discountTotal: 1900,
      couponCode: 'NEXA10',
      storeCreditApplied: 500,
      taxableAmount: 14491,
      cgstTotal: 1304,
      sgstTotal: 1304,
      igstTotal: 0,
      taxTotal: 2608,
      shippingTotal: 0,
      codFee: 0,
      grandTotal: 16599,
      shippingAddress: {
        fullName: 'Aarav Sharma',
        line1: '12th Main, Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038',
      },
      items: [
        {
          titleSnapshot: 'Kora Reference ANC Headphones',
          variantTitleSnapshot: 'Obsidian Black',
          sku: 'KORA-ANC-BLK',
          hsnCode: '8518',
          gstRate: 18,
          quantity: 1,
          unitPriceSnapshot: 18999,
          lineTotal: 18999,
        },
      ],
    }

    const invoicePdf = buildGstInvoicePdfBuffer(sampleOrder, {
      storeName: 'NexaStore',
      storeGstin: '29AABCN4821K1Z5',
      warehouseAddress: 'Bengaluru, Karnataka',
    })
    const invoiceStr = invoicePdf.toString('utf8')
    expect(invoiceStr.startsWith('%PDF-1.4')).toBe(true)
    expect(invoiceStr.includes('%%EOF')).toBe(true)
    expect(invoiceStr.includes('NX-INV-2026-000105')).toBe(true)
    expect(invoiceStr.includes('29ABCDE1234F1Z5')).toBe(true)

    const creditNoteStr = buildGstInvoicePdfBuffer(
      sampleOrder,
      { storeName: 'NexaStore', storeGstin: '29AABCN4821K1Z5', warehouseAddress: 'Bengaluru' },
      'credit_note',
    ).toString('utf8')
    expect(creditNoteStr.includes('GST CREDIT NOTE')).toBe(true)
    expect(creditNoteStr.includes('NX-CN-2026-000105')).toBe(true)
  })

  it('creates and verifies HMAC-signed 6-digit COD OTP challenges', () => {
    const ch = createCodOtpChallenge({
      phone: '+91 98801 55432',
      email: 'aarav@example.in',
    })
    expect(ch.code).toMatch(/^\d{6}$/)
    expect(
      verifyCodOtpChallenge({ phone: '9880155432', code: ch.code, token: ch.token }),
    ).toEqual({ valid: true })

    expect(
      verifyCodOtpChallenge({ phone: '9880155432', code: '000000', token: ch.token }).valid,
    ).toBe(false)
    expect(
      verifyCodOtpChallenge({ phone: '9999900000', code: ch.code, token: ch.token }).valid,
    ).toBe(false)
  })

  it('generates valid RFC 6238 TOTP secrets, otpauth URIs, and verifies tokens', () => {
    const secret = generateTotpSecret()
    expect(secret.length).toBeGreaterThanOrEqual(16)
    const uri = buildOtpAuthUri({ email: 'admin@nexastore.in', secret })
    expect(uri.startsWith('otpauth://totp/')).toBe(true)

    const now = Date.now()
    const validCode = generateTotpToken(secret, now)
    expect(verifyTotpCode(secret, validCode, now)).toBe(true)
    expect(verifyTotpCode(secret, '000000', now)).toBe(false)
  })

  it('executes Razorpay refunds via live API when configured and falls back cleanly in demo mode', async () => {
    const demo = await executeGatewayRefund({
      provider: 'demo_gateway',
      amountInr: 1999,
      orderNumber: 'NX-2026-000101',
    })
    expect(demo.ok).toBe(true)
    expect(demo.mode).toBe('demo_adapter')
    expect(demo.refundId.startsWith('rfnd_demo_')).toBe(true)

    process.env.RAZORPAY_KEY_ID = 'rzp_test_123'
    process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_abc'
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'rfnd_live_999', status: 'processed' }),
    }) as unknown as typeof fetch

    const live = await executeGatewayRefund({
      provider: 'razorpay',
      providerPaymentId: 'pay_ABC123',
      amountInr: 4999,
      orderNumber: 'NX-2026-000102',
    })
    expect(live).toEqual({
      ok: true,
      refundId: 'rfnd_live_999',
      status: 'processed',
      mode: 'live_api',
    })

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { description: 'Insufficient balance for refund' } }),
    }) as unknown as typeof fetch

    await expect(
      executeGatewayRefund({
        provider: 'razorpay',
        providerPaymentId: 'pay_ABC123',
        amountInr: 4999,
        orderNumber: 'NX-2026-000102',
      }),
    ).rejects.toThrow('Insufficient balance for refund')
  })

  it('enforces distributed rate limit async fallback in memory cleanly', async () => {
    const key = `test-rl-${Date.now()}`
    const r1 = await checkRateLimitAsync(key, 2, 10_000)
    const r2 = await checkRateLimitAsync(key, 2, 10_000)
    const r3 = await checkRateLimitAsync(key, 2, 10_000)
    expect(r1.allowed).toBe(true)
    expect(r2.allowed).toBe(true)
    expect(r3.allowed).toBe(false)
    expect(r3.backend).toBe('memory')
  })
})
