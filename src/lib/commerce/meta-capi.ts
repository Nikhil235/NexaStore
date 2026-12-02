import 'server-only'
import crypto from 'crypto'

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex')
}

export async function sendMetaCapiPurchase(params: {
  orderNumber: string
  email: string
  phone?: string
  grandTotal: number
  currency?: string
  eventSourceUrl?: string
}) {
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim()
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim()
  if (!pixelId || !accessToken) return { sent: false as const, reason: 'not_configured' }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: [
            {
              event_name: 'Purchase',
              event_time: Math.floor(Date.now() / 1000),
              event_id: `purchase_${params.orderNumber}`,
              action_source: 'website',
              event_source_url: params.eventSourceUrl,
              user_data: {
                em: [sha256Hex(params.email)],
                ...(params.phone ? { ph: [sha256Hex(params.phone.replace(/\D/g, ''))] } : {}),
              },
              custom_data: {
                currency: params.currency ?? 'INR',
                value: params.grandTotal,
                order_id: params.orderNumber,
              },
            },
          ],
        }),
        signal: AbortSignal.timeout(4000),
      },
    )
    return { sent: res.ok }
  } catch {
    return { sent: false as const, reason: 'network_error' }
  }
}
