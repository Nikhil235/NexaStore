import { z } from 'zod'

export const indianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, 'Enter a valid 6-digit Indian pincode')

export const indianPhoneSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/[\s-]+/g, ''))
  .pipe(
    z
      .string()
      .regex(/^(\+91)?[6-9][0-9]{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  )

export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
    'Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5)',
  )

export const addressSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1).max(40).default('Home'),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: indianPhoneSchema,
  line1: z.string().trim().min(4, 'Street / House address is required').max(200),
  line2: z.string().trim().max(200).optional().default(''),
  landmark: z.string().trim().max(150).optional().default(''),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2, 'State is required').max(80),
  pincode: indianPincodeSchema,
  country: z.string().trim().default('India'),
  isDefaultShipping: z.boolean().optional().default(false),
  isDefaultBilling: z.boolean().optional().default(false),
})

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  phone: indianPhoneSchema.optional().or(z.literal('')),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
})

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  totpCode: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'Enter a valid 6-digit authenticator code')
    .optional()
    .or(z.literal('')),
})

export const addCartItemSchema = z.object({
  variantId: z.string().min(1, 'Variant is required'),
  quantity: z.coerce.number().int().min(1).max(20).default(1),
})

export const updateCartItemSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(20),
  newVariantId: z.string().min(1).optional(),
})

export const couponApplySchema = z.object({
  code: z.string().trim().min(2, 'Enter a coupon code').max(40).toUpperCase(),
})

export const checkoutQuoteSchema = z.object({
  shippingState: z.string().trim().min(2).optional(),
  pincode: z.string().trim().optional(),
  shippingMethod: z.enum(['standard', 'express']).default('standard'),
  paymentMethod: z.enum(['upi', 'card', 'netbanking', 'cod']).default('upi'),
  couponCode: z.string().trim().optional().nullable(),
})

export const createOrderSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(128),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  phone: indianPhoneSchema,
  buyerGstin: gstinSchema.optional().or(z.literal('')),
  shippingAddress: addressSchema,
  billingSameAsShipping: z.boolean().default(true),
  billingAddress: addressSchema.optional(),
  shippingMethod: z.enum(['standard', 'express']).default('standard'),
  paymentMethod: z.enum(['upi', 'card', 'netbanking', 'cod']).default('upi'),
  couponCode: z.string().trim().optional().nullable(),
  applyStoreCredit: z.boolean().optional().default(false),
  giftCardCode: z.string().trim().max(40).optional().nullable(),
  codOtpCode: z.string().trim().max(10).optional(),
  codOtpToken: z.string().trim().max(500).optional(),
  attribution: z
    .object({
      utmSource: z.string().trim().max(100).optional(),
      utmMedium: z.string().trim().max(100).optional(),
      utmCampaign: z.string().trim().max(150).optional(),
      utmTerm: z.string().trim().max(120).optional(),
      utmContent: z.string().trim().max(120).optional(),
      referrer: z.string().trim().max(300).optional(),
      landingPath: z.string().trim().max(240).optional(),
    })
    .optional(),
})

export const confirmPaymentSchema = z.object({
  orderNumber: z.string().trim().min(4),
  email: z.string().trim().email().toLowerCase().optional(),
  outcome: z.enum(['succeed', 'fail']).default('succeed'),
  upiId: z.string().trim().max(80).optional(),
  cardLast4: z.string().trim().max(4).optional(),
  bankName: z.string().trim().max(80).optional(),
  failureReason: z.string().trim().max(200).optional(),
})

export const razorpayVerifySchema = z.object({
  orderNumber: z.string().trim().min(4),
  razorpay_order_id: z.string().trim().min(4),
  razorpay_payment_id: z.string().trim().min(4),
  razorpay_signature: z.string().trim().min(16),
})

export const cancelPaymentSchema = z.object({
  orderNumber: z.string().trim().min(4),
  email: z.string().trim().email().toLowerCase().optional(),
  mode: z.enum(['cancelled', 'failed']).default('cancelled'),
  reason: z.string().trim().max(240).optional(),
})

export const retryPaymentSchema = z.object({
  orderNumber: z.string().trim().min(4),
  email: z.string().trim().email().toLowerCase().optional(),
  idempotencyKey: z.string().trim().min(8).max(128),
})

export const trackOrderSchema = z.object({
  orderNumber: z.string().trim().min(4, 'Order number is required').toUpperCase(),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
})

export const createReviewSchema = z.object({
  productId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  body: z.string().trim().min(10, 'Review must be at least 10 characters').max(1500),
  photoUrls: z
    .array(
      z
        .string()
        .trim()
        .max(400)
        .refine(
          (val) => val.startsWith('https://') || val.startsWith('/api/media/'),
          'Image URL must be https:// or uploaded media path',
        ),
    )
    .max(3)
    .optional()
    .default([]),
})

export const newsletterSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  source: z.string().trim().max(40).default('homepage'),
  website: z.string().max(200).optional().default(''),
})

export const contactSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(100),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  phone: z.string().trim().max(20).optional().default(''),
  subject: z.string().trim().min(3, 'Subject is required').max(150),
  orderNumber: z.string().trim().max(40).optional().default(''),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2500),
  website: z.string().max(200).optional().default(''),
})

export const returnRequestSchema = z.object({
  reason: z.string().trim().min(8, 'Please explain the reason for return or cancellation').max(600),
  resolutionType: z.enum(['refund', 'exchange', 'store_credit']).optional().default('refund'),
  requestedItems: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(80),
        title: z.string().trim().min(1).max(160),
        quantity: z.coerce.number().int().min(1).max(50),
      }),
    )
    .max(20)
    .optional()
    .default([]),
  photoUrls: z
    .array(
      z
        .string()
        .trim()
        .max(400)
        .refine(
          (val) => val.startsWith('https://') || val.startsWith('/api/media/'),
          'Photo URL must be https:// or uploaded media path',
        ),
    )
    .max(4)
    .optional()
    .default([]),
})

export const adminInventoryAdjustSchema = z.object({
  variantId: z.string().min(1),
  delta: z.coerce.number().int().refine((v) => v !== 0, 'Adjustment cannot be zero'),
  note: z.string().trim().min(2).max(250),
})

export const adminOrderUpdateSchema = z.object({
  status: z
    .enum([
      'pending_payment',
      'payment_failed',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'return_requested',
      'refunded',
    ])
    .optional(),
  fulfillmentStatus: z
    .enum(['unfulfilled', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'returned'])
    .optional(),
  paymentStatus: z
    .enum([
      'pending',
      'authorized',
      'paid',
      'cod_pending',
      'cod_collected',
      'failed',
      'partially_refunded',
      'refunded',
    ])
    .optional(),
  carrier: z.enum(['Delhivery', 'Shiprocket', 'BlueDart', 'Manual']).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
  trackingUrl: z.string().trim().max(300).optional(),
  estimatedDelivery: z.string().trim().max(80).optional(),
  action: z.enum(['update', 'cancel', 'refund']).default('update'),
  refundAmount: z.coerce.number().min(0).optional(),
  refundDestination: z.enum(['original', 'store_credit']).optional().default('original'),
  restoreStock: z.boolean().optional(),
  returnStatus: z.enum(['none', 'requested', 'approved', 'rejected', 'completed']).optional(),
  resolutionNote: z.string().trim().max(400).optional(),
})

export const adminCouponSchema = z.object({
  code: z.string().trim().min(3).max(32).toUpperCase(),
  description: z.string().trim().max(200).optional().default(''),
  type: z.enum(['percentage', 'fixed']),
  value: z.coerce.number().positive(),
  maxDiscountAmount: z.coerce.number().min(0).optional().nullable(),
  minOrderAmount: z.coerce.number().min(0).default(0),
  maxUses: z.coerce.number().int().min(1).optional().nullable(),
  startsAt: z.string().optional().nullable(),
  expiresAt: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
})
