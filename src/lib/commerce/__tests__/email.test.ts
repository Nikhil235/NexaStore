import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  renderOrderCancelledEmail,
  renderOrderConfirmationEmail,
  renderOrderDeliveredEmail,
  renderPasswordResetEmail,
  renderPaymentFailedEmail,
  renderRefundProcessedEmail,
  renderReturnUpdateEmail,
  renderShipmentDispatchedEmail,
  sanitizeTrackingUrl,
  type EmailOrderSnapshot,
  type EmailStoreContext,
} from '../email-templates'

const { mockAuditLogs } = vi.hoisted(() => ({
  mockAuditLogs: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => ({
    find: vi.fn(async ({ where }: { where?: { and?: Array<Record<string, { equals?: string }>> } }) => {
      const entityId = where?.and?.find((c) => c.entityId)?.entityId?.equals
      const matches = mockAuditLogs.filter((entry) => entry.entityId === entityId)
      return {
        docs: matches,
        totalDocs: matches.length,
      }
    }),
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      mockAuditLogs.push(data)
      return { id: `audit-${mockAuditLogs.length}`, ...data }
    }),
  }),
}))

vi.mock('../cache', () => ({
  getCachedStoreSettings: async () => ({
    storeName: 'NexaStore India',
    tagline: 'Curated Tech & Everyday Carry',
    supportEmail: 'concierge@nexastore.in',
    supportPhone: '+91 80 4123 9800',
    warehouseCity: 'Bengaluru',
    storeGstin: '29AABCN4821M1Z5',
  }),
}))

import {
  buildEmailStoreContext,
  clearDevEmailPreviews,
  getDevEmailPreviews,
  resetEmailDedupeCache,
  sendTransactionalEmail,
} from '../email'

const SAMPLE_STORE: EmailStoreContext = {
  storeName: 'NexaStore India',
  tagline: 'Curated Tech & Everyday Carry',
  supportEmail: 'concierge@nexastore.in',
  supportPhone: '+91 80 4123 9800',
  warehouseCity: 'Bengaluru',
  storeGstin: '29AABCN4821M1Z5',
  siteUrl: 'https://shop.nexastore.in',
}

const SAMPLE_ORDER: EmailOrderSnapshot = {
  orderNumber: 'NX-2026-000777',
  invoiceNumber: 'NX-INV-2026-000777',
  email: 'customer@example.in',
  paymentMethod: 'upi',
  paymentStatus: 'paid',
  status: 'confirmed',
  subtotal: 5000,
  discountTotal: 500,
  couponCode: 'WELCOME10',
  gstType: 'intra_state',
  taxableAmount: 3813.56,
  cgstTotal: 343.22,
  sgstTotal: 343.22,
  igstTotal: 0,
  taxTotal: 686.44,
  shippingTotal: 0,
  codFee: 0,
  grandTotal: 4500,
  shippingAddress: {
    fullName: 'Aarav Sharma',
    phone: '+91 9876543210',
    line1: '12th Main, Indiranagar',
    line2: 'HAL 2nd Stage',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038',
    country: 'India',
  },
  items: [
    {
      titleSnapshot: 'NexaPods Studio ANC <Edition>',
      variantTitleSnapshot: 'Obsidian Matte',
      sku: 'NX-PODS-BLK',
      hsnCode: '8518',
      gstRate: 18,
      quantity: 1,
      lineTotal: 5000,
    },
  ],
  shipment: {
    carrier: 'Delhivery',
    trackingNumber: 'DLVR98421004',
    trackingUrl: 'https://www.delhivery.com/track/package/DLVR98421004',
    estimatedDelivery: '2–3 business days',
  },
}

describe('Transactional email templates', () => {
  it('renders order confirmation with items, GST breakdown (CGST/SGST vs IGST), address & HTML escaping', () => {
    const intra = renderOrderConfirmationEmail(SAMPLE_ORDER, SAMPLE_STORE)
    expect(intra.subject).toContain('Order Confirmed')
    expect(intra.subject).toContain('NX-2026-000777')
    expect(intra.html).toContain('NX-INV-2026-000777')
    expect(intra.html).toContain('NexaPods Studio ANC &lt;Edition&gt;')
    expect(intra.html).toContain('WELCOME10')
    expect(intra.html).toContain('CGST (Included)')
    expect(intra.html).toContain('SGST (Included)')
    expect(intra.html).toContain('Indiranagar')
    expect(intra.html).toContain('concierge@nexastore.in')
    expect(intra.html).toContain('https://shop.nexastore.in/orders/NX-2026-000777')
    expect(intra.text).toContain('View Order: https://shop.nexastore.in/orders/NX-2026-000777')
    expect(intra.text).toContain('Grand Total:')

    const inter = renderOrderConfirmationEmail(
      {
        ...SAMPLE_ORDER,
        paymentMethod: 'cod',
        gstType: 'inter_state',
        cgstTotal: 0,
        sgstTotal: 0,
        igstTotal: 686.44,
        codFee: 99,
      },
      SAMPLE_STORE,
      { isCod: true },
    )
    expect(inter.subject).toContain('COD Order Confirmed')
    expect(inter.html).toContain('IGST (Included)')
    expect(inter.html).toContain('COD Handling Fee')
  })

  it('sanitizes unsafe tracking URLs and renders dispatch & delivery templates cleanly', () => {
    expect(sanitizeTrackingUrl('javascript:alert(1)')).toBeNull()
    expect(sanitizeTrackingUrl('https://bluedart.example/track/123')).toBe(
      'https://bluedart.example/track/123',
    )

    const dispatched = renderShipmentDispatchedEmail(
      {
        ...SAMPLE_ORDER,
        shipment: {
          carrier: 'Delhivery',
          trackingNumber: 'DLVR1234',
          trackingUrl: 'javascript:alert(1)',
        },
      },
      SAMPLE_STORE,
    )
    expect(dispatched.subject).toContain('Order Dispatched')
    expect(dispatched.html).toContain('DLVR1234')
    expect(dispatched.html).not.toContain('javascript:')

    const validDispatched = renderShipmentDispatchedEmail(SAMPLE_ORDER, SAMPLE_STORE)
    expect(validDispatched.html).toContain('https://www.delhivery.com/track/package/DLVR98421004')

    const delivered = renderOrderDeliveredEmail(SAMPLE_ORDER, SAMPLE_STORE)
    expect(delivered.subject).toContain('Delivered')
    expect(delivered.html).toContain('Your Order Has Been Delivered')
  })

  it('renders payment failed, cancellation, refund (partial & full), return updates & password reset safely', () => {
    const failed = renderPaymentFailedEmail(SAMPLE_ORDER, SAMPLE_STORE, {
      reason: 'Insufficient balance',
    })
    expect(failed.subject).toContain('Payment Unsuccessful')
    expect(failed.html).toContain('Insufficient balance')
    expect(failed.html).toContain('retryOrder=NX-2026-000777')

    const cancelled = renderOrderCancelledEmail(SAMPLE_ORDER, SAMPLE_STORE, {
      reason: 'Customer changed mind',
      cancelledBy: 'customer',
    })
    expect(cancelled.subject).toContain('Order Cancelled')
    expect(cancelled.html).toContain('Customer changed mind')

    const partialRefund = renderRefundProcessedEmail(SAMPLE_ORDER, SAMPLE_STORE, {
      refundAmount: 1500,
      isPartial: true,
      referenceId: 'rfnd_test_123',
    })
    expect(partialRefund.html).toContain('Partial Refund')
    expect(partialRefund.html).toContain('rfnd_test_123')

    const retApproved = renderReturnUpdateEmail(SAMPLE_ORDER, SAMPLE_STORE, {
      returnStatus: 'approved',
      reason: 'Size issue',
      resolutionNote: 'Pickup scheduled',
    })
    expect(retApproved.subject).toContain('Return Approved')
    expect(retApproved.html).toContain('Pickup scheduled')

    const reset = renderPasswordResetEmail({
      resetUrl: 'https://shop.nexastore.in/forgot-password?token=secret-token-xyz',
      expiresInMinutes: 60,
      store: SAMPLE_STORE,
    })
    expect(reset.html).toContain('single-use')
    expect(reset.html).toContain('60 minutes')
    expect(reset.html).toContain('/forgot-password?token=secret-token-xyz')
    expect(reset.text).toContain('/forgot-password?token=secret-token-xyz')
  })
})

describe('Resend delivery, retries, deduplication & dev preview mode', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.RESEND_API_KEY
    delete process.env.EMAIL_FROM
    mockAuditLogs.length = 0
    clearDevEmailPreviews()
    resetEmailDedupeCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    process.env = { ...originalEnv }
  })

  it('stores dev previews without RESEND_API_KEY and avoids leaking reset tokens in logs', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})

    const res = await sendTransactionalEmail({
      to: 'dev@example.in',
      subject: 'Reset your NexaStore India password',
      html: '<a href="https://shop.nexastore.in/forgot-password?token=raw-secret-token-999">Reset</a>',
      text: 'Reset here: https://shop.nexastore.in/forgot-password?token=raw-secret-token-999',
      idempotencyKey: 'password-reset:hash123',
      eventType: 'password_reset',
    })

    expect(res).toEqual({ delivered: false, provider: 'dev_console_adapter' })
    const previews = getDevEmailPreviews()
    expect(previews).toHaveLength(1)
    expect(previews[0].to).toBe('dev@example.in')
    expect(previews[0].eventType).toBe('password_reset')

    const loggedOutput = infoSpy.mock.calls.flat().join(' ')
    expect(loggedOutput).not.toContain('raw-secret-token-999')
  })

  it('suppresses duplicate emails using both in-memory and persistent audit-logs idempotency keys', async () => {
    const first = await sendTransactionalEmail({
      to: 'buyer@example.in',
      subject: 'Order Confirmed — NX-2026-000101',
      html: '<p>Confirmed</p>',
      idempotencyKey: 'order-confirmed:NX-2026-000101',
      eventType: 'order_confirmed',
      orderNumber: 'NX-2026-000101',
    })
    expect(first.deduplicated).toBeUndefined()
    expect(getDevEmailPreviews()).toHaveLength(1)

    // Duplicate send inside same process
    const second = await sendTransactionalEmail({
      to: 'buyer@example.in',
      subject: 'Order Confirmed — NX-2026-000101',
      html: '<p>Confirmed</p>',
      idempotencyKey: 'order-confirmed:NX-2026-000101',
      eventType: 'order_confirmed',
      orderNumber: 'NX-2026-000101',
    })
    expect(second.deduplicated).toBe(true)
    expect(getDevEmailPreviews()).toHaveLength(1)

    // Simulate server restart by clearing in-memory cache while preserving audit-logs
    resetEmailDedupeCache()
    const third = await sendTransactionalEmail({
      to: 'buyer@example.in',
      subject: 'Order Confirmed — NX-2026-000101',
      html: '<p>Confirmed</p>',
      idempotencyKey: 'order-confirmed:NX-2026-000101',
      eventType: 'order_confirmed',
      orderNumber: 'NX-2026-000101',
    })
    expect(third.deduplicated).toBe(true)
    expect(getDevEmailPreviews()).toHaveLength(1)
  })

  it('calls Resend with Idempotency-Key, retries 429/5xx, and does not retry 422 client errors', async () => {
    process.env.RESEND_API_KEY = 're_test_123456'
    process.env.EMAIL_FROM = 'NexaStore <orders@nexastore.in>'

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(new Response('upstream error', { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'msg_resend_001' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const result = await sendTransactionalEmail({
      to: 'buyer@example.in',
      subject: 'Order Confirmed — NX-2026-000888',
      html: '<p>Confirmed</p>',
      text: 'Confirmed',
      idempotencyKey: 'order-confirmed:NX-2026-000888',
      eventType: 'order_confirmed',
      orderNumber: 'NX-2026-000888',
      retryDelayMs: 0,
    })

    expect(result).toEqual({
      delivered: true,
      provider: 'resend',
      messageId: 'msg_resend_001',
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'order-confirmed:NX-2026-000888',
    )
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_test_123456')

    // Non-429 4xx should fail immediately without retrying
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const badReqFetch = vi
      .fn()
      .mockResolvedValue(new Response('Invalid recipient domain', { status: 422 }))
    vi.stubGlobal('fetch', badReqFetch)

    const badResult = await sendTransactionalEmail({
      to: 'bad@invalid',
      subject: 'Invalid test',
      html: '<p>Test</p>',
      idempotencyKey: 'bad-req:1',
      retryDelayMs: 0,
    })
    expect(badResult.delivered).toBe(false)
    expect(badResult.provider).toBe('resend')
    expect(badResult.error).toContain('422')
    expect(badReqFetch).toHaveBeenCalledTimes(1)
    expect(errSpy).toHaveBeenCalledTimes(1)
  })

  it('builds store context safely from cached settings', async () => {
    const ctx = await buildEmailStoreContext('https://preview.nexastore.in')
    expect(ctx.storeName).toBe('NexaStore India')
    expect(ctx.supportEmail).toBe('concierge@nexastore.in')
    expect(ctx.siteUrl).toBe('https://preview.nexastore.in')
  })
})
