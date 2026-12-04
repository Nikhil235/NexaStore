import { describe, expect, it } from 'vitest'
import {
  addCartItemSchema,
  addressSchema,
  adminInventoryAdjustSchema,
  adminOrderUpdateSchema,
  cancelPaymentSchema,
  checkoutQuoteSchema,
  confirmPaymentSchema,
  contactSchema,
  couponApplySchema,
  createOrderSchema,
  createReviewSchema,
  gstinSchema,
  indianPhoneSchema,
  indianPincodeSchema,
  loginSchema,
  newsletterSchema,
  razorpayVerifySchema,
  registerSchema,
  retryPaymentSchema,
  returnRequestSchema,
  trackOrderSchema,
  updateCartItemSchema,
} from '@/lib/validation/schemas'

describe('Zod validation schemas (Indian formats, auth, cart, checkout & admin)', () => {
  it('validates Indian phone numbers, pincodes, and GSTINs', () => {
    expect(indianPhoneSchema.parse('+91 98801-55432')).toBe('+919880155432')
    expect(indianPhoneSchema.safeParse('1234567890').success).toBe(false)
    expect(indianPhoneSchema.safeParse('98801').success).toBe(false)

    expect(indianPincodeSchema.parse('560038')).toBe('560038')
    expect(indianPincodeSchema.safeParse('056038').success).toBe(false)
    expect(indianPincodeSchema.safeParse('5600A8').success).toBe(false)

    expect(gstinSchema.parse('29abcde1234f1z5')).toBe('29ABCDE1234F1Z5')
    expect(gstinSchema.safeParse('29ABCDE1234F1X5').success).toBe(false)
    expect(gstinSchema.safeParse('BADGSTIN').success).toBe(false)
  })

  it('rejects invalid registration, login, and address payloads', () => {
    expect(registerSchema.safeParse({ name: 'A', email: 'not-an-email', password: 'short' }).success).toBe(false)
    expect(registerSchema.safeParse({ name: 'Aarav', email: 'User@Example.com', phone: '9880155432', password: 'QaPassword#2026' }).success).toBe(true)

    expect(loginSchema.safeParse({ email: 'bad', password: '' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'user@example.com', password: 'secret', totpCode: '12345' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'user@example.com', password: 'secret', totpCode: '123456' }).success).toBe(true)

    expect(addressSchema.safeParse({ fullName: 'A', phone: '123', line1: 'x', city: 'B', state: 'K', pincode: '000' }).success).toBe(false)
  })

  it('validates cart, coupon, quote, and checkout order creation payloads', () => {
    expect(addCartItemSchema.safeParse({ variantId: '', quantity: 21 }).success).toBe(false)
    expect(addCartItemSchema.safeParse({ variantId: 'v1', quantity: 2 }).success).toBe(true)

    expect(updateCartItemSchema.safeParse({ quantity: -1 }).success).toBe(false)
    expect(couponApplySchema.parse({ code: ' qa10pct ' }).code).toBe('QA10PCT')

    expect(checkoutQuoteSchema.safeParse({ shippingMethod: 'drone', paymentMethod: 'crypto' }).success).toBe(false)
    expect(
      createOrderSchema.safeParse({
        idempotencyKey: 'short',
        email: 'bad',
        phone: '1111111111',
        shippingAddress: {
          fullName: 'A',
          phone: '123',
          line1: 'no',
          city: 'B',
          state: 'K',
          pincode: '012345',
        },
      }).success,
    ).toBe(false)

    expect(
      createOrderSchema.safeParse({
        idempotencyKey: 'idem_12345678',
        email: 'buyer@nexastore.test',
        phone: '9880155432',
        buyerGstin: '29ABCDE1234F1Z5',
        shippingAddress: {
          fullName: 'Aarav Kulkarni',
          phone: '9880155432',
          line1: '42 12th Main Indiranagar',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560038',
        },
        shippingMethod: 'standard',
        paymentMethod: 'upi',
      }).success,
    ).toBe(true)
  })

  it('validates payment confirm/verify/cancel/retry, track, reviews, contact, newsletter, returns & admin payloads', () => {
    expect(confirmPaymentSchema.safeParse({ orderNumber: 'NX', outcome: 'invalid' }).success).toBe(false)
    expect(razorpayVerifySchema.safeParse({ orderNumber: 'NX', razorpay_order_id: 'o', razorpay_payment_id: 'p', razorpay_signature: 'short' }).success).toBe(false)
    expect(cancelPaymentSchema.safeParse({ orderNumber: 'NX-1001', mode: 'cancelled' }).success).toBe(true)
    expect(retryPaymentSchema.safeParse({ orderNumber: 'NX-1001', idempotencyKey: 'bad' }).success).toBe(false)
    expect(trackOrderSchema.safeParse({ orderNumber: 'NX-1001', email: 'bad' }).success).toBe(false)

    expect(createReviewSchema.safeParse({ productId: 'p1', rating: 6, title: 'ab', body: 'too short', photoUrls: ['http://insecure.example/x.jpg'] }).success).toBe(false)
    expect(newsletterSchema.safeParse({ email: 'bad' }).success).toBe(false)
    expect(contactSchema.safeParse({ name: 'A', email: 'bad', subject: 'x', message: 'short' }).success).toBe(false)
    expect(returnRequestSchema.safeParse({ reason: 'short', resolutionType: 'cash' }).success).toBe(false)

    expect(adminInventoryAdjustSchema.safeParse({ variantId: 'v1', delta: 0, note: 'ok' }).success).toBe(false)
    expect(adminOrderUpdateSchema.safeParse({ status: 'teleported', carrier: 'DHL' }).success).toBe(false)
    expect(adminOrderUpdateSchema.safeParse({ status: 'shipped', carrier: 'Delhivery', trackingNumber: 'DLV12345' }).success).toBe(true)
  })
})
