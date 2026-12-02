import { apiError, apiOk } from '@/lib/api-response'
import { isDemoPaymentsEnabled } from '@/lib/commerce/payments'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const payload = await getPayloadClient()
    const count = await payload.count({
      collection: 'products',
      overrideAccess: true,
    })

    const hasRazorpayKeys = Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim(),
    )

    return apiOk({
      status: 'ok',
      database: 'connected',
      productCount: Number(count.totalDocs ?? 0),
      integrations: {
        paymentMode: hasRazorpayKeys
          ? 'razorpay'
          : isDemoPaymentsEnabled()
            ? 'demo'
            : 'cod_only',
        emailProvider: process.env.RESEND_API_KEY?.trim()
          ? 'resend'
          : process.env.NODE_ENV !== 'production'
            ? 'dev_preview'
            : 'disabled',
        shippingWebhookConfigured: Boolean(process.env.SHIPPING_WEBHOOK_SECRET?.trim()),
        searchIndexingEnabled: process.env.ALLOW_SEARCH_INDEXING === 'true',
      },
      timestamp: new Date().toISOString(),
    })
  } catch {
    return apiError('HEALTH_CHECK_FAILED', 'Database unavailable.', 503)
  }
}
