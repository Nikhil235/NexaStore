import crypto from 'crypto'

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string
  razorpayPaymentId: string
  razorpaySignature: string
  keySecret?: string
}): boolean {
  const secret = params.keySecret ?? process.env.RAZORPAY_KEY_SECRET
  if (
    !secret ||
    !params.razorpayOrderId ||
    !params.razorpayPaymentId ||
    !params.razorpaySignature
  ) {
    return false
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex')
  return safeTimingEqual(expected, params.razorpaySignature.trim())
}

export function verifyGatewayWebhookSignature(params: {
  provider: 'stripe' | 'razorpay' | 'demo_gateway'
  rawBody: string
  signatureHeader: string | null
  secret?: string
}): boolean {
  if (params.provider === 'razorpay') {
    const secret = params.secret ?? process.env.RAZORPAY_WEBHOOK_SECRET
    if (!secret || !params.signatureHeader) return false
    const expected = crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex')
    return safeTimingEqual(expected, params.signatureHeader.trim())
  }

  if (params.provider === 'stripe') {
    const secret = params.secret ?? process.env.STRIPE_WEBHOOK_SECRET
    if (!secret || !params.signatureHeader) return false
    const parts: Record<string, string> = {}
    for (const segment of params.signatureHeader.split(',')) {
      const eqIdx = segment.indexOf('=')
      if (eqIdx > 0) {
        parts[segment.slice(0, eqIdx).trim()] = segment.slice(eqIdx + 1).trim()
      }
    }
    if (!parts.t || !parts.v1) return false
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${parts.t}.${params.rawBody}`)
      .digest('hex')
    return safeTimingEqual(expected, parts.v1)
  }

  return false
}

export interface ParsedRazorpayWebhook {
  eventType: string
  razorpayOrderId: string | null
  razorpayPaymentId: string | null
  razorpayRefundId: string | null
  notesOrderId: string | null
  amountPaise: number | null
  currency: string | null
  refundAmountInr: number | null
  failureReason: string | null
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : undefined
}

export function parseRazorpayWebhookPayload(event: Record<string, unknown>): ParsedRazorpayWebhook {
  const eventType = String(event.event || event.type || 'unknown')
  const payloadObj = asRecord(event.payload)
  const paymentEntity = asRecord(asRecord(payloadObj?.payment)?.entity)
  const orderEntity = asRecord(asRecord(payloadObj?.order)?.entity)
  const refundEntity = asRecord(asRecord(payloadObj?.refund)?.entity)

  const paymentNotes = asRecord(paymentEntity?.notes)
  const orderNotes = asRecord(orderEntity?.notes)
  const refundNotes = asRecord(refundEntity?.notes)
  const topNotes = asRecord(event.notes) ?? asRecord(event.metadata)

  const notesOrderIdRaw =
    paymentNotes?.orderId ??
    orderNotes?.orderId ??
    refundNotes?.orderId ??
    topNotes?.orderId ??
    null

  const razorpayOrderIdRaw =
    paymentEntity?.order_id ?? orderEntity?.id ?? refundEntity?.order_id ?? null

  const razorpayPaymentIdRaw =
    paymentEntity?.id ?? refundEntity?.payment_id ?? null

  const razorpayRefundIdRaw = refundEntity?.id ?? null

  const amountPaise =
    typeof paymentEntity?.amount === 'number'
      ? paymentEntity.amount
      : typeof orderEntity?.amount === 'number'
        ? orderEntity.amount
        : null

  const currencyRaw =
    paymentEntity?.currency ?? orderEntity?.currency ?? refundEntity?.currency ?? null

  const refundAmountInr =
    typeof refundEntity?.amount === 'number'
      ? Math.round(refundEntity.amount) / 100
      : null

  const failureReasonRaw =
    paymentEntity?.error_description ??
    paymentEntity?.error_reason ??
    topNotes?.reason ??
    null

  return {
    eventType,
    razorpayOrderId: razorpayOrderIdRaw ? String(razorpayOrderIdRaw) : null,
    razorpayPaymentId: razorpayPaymentIdRaw ? String(razorpayPaymentIdRaw) : null,
    razorpayRefundId: razorpayRefundIdRaw ? String(razorpayRefundIdRaw) : null,
    notesOrderId: notesOrderIdRaw ? String(notesOrderIdRaw) : null,
    amountPaise,
    currency: currencyRaw ? String(currencyRaw).toUpperCase() : null,
    refundAmountInr,
    failureReason: failureReasonRaw ? String(failureReasonRaw) : null,
  }
}
