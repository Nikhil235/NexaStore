import 'server-only'

export interface DevWhatsAppPreview {
  id: string
  to: string
  templateKey: string
  text: string
  orderNumber?: string
  sentAt: string
  mode: 'live_api' | 'dev_preview'
}

const g = globalThis as unknown as {
  __nexastoreWaSentKeys?: Set<string>
  __nexastoreWaPreviews?: DevWhatsAppPreview[]
}

const sentKeys = g.__nexastoreWaSentKeys ?? (g.__nexastoreWaSentKeys = new Set())
const previews = g.__nexastoreWaPreviews ?? (g.__nexastoreWaPreviews = [])

function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  if (digits.startsWith('91') && digits.length === 12) return digits
  return digits
}

export function getDevWhatsAppPreviews(limit = 30): DevWhatsAppPreview[] {
  return previews.slice(-limit).reverse()
}

export async function sendWhatsAppMessage(params: {
  to: string
  templateKey: string
  text: string
  dedupeKey?: string
  orderNumber?: string
}): Promise<{ ok: boolean; deduplicated?: boolean; mode: 'live_api' | 'dev_preview' }> {
  const cleanPhone = normalizeIndianPhone(params.to)
  if (!cleanPhone || cleanPhone.length < 10) {
    return { ok: false, mode: 'dev_preview' }
  }

  if (params.dedupeKey && sentKeys.has(params.dedupeKey)) {
    return { ok: true, deduplicated: true, mode: 'dev_preview' }
  }
  if (params.dedupeKey) sentKeys.add(params.dedupeKey)

  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim()
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()

  if (token && phoneNumberId) {
    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cleanPhone,
          type: 'text',
          text: { body: params.text },
        }),
        signal: AbortSignal.timeout(5000),
      })
      if (res.ok) {
        return { ok: true, mode: 'live_api' }
      }
    } catch {
      // Log dev fallback below if live Meta API call errors
    }
  }

  previews.push({
    id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    to: `+${cleanPhone}`,
    templateKey: params.templateKey,
    text: params.text,
    orderNumber: params.orderNumber,
    sentAt: new Date().toISOString(),
    mode: 'dev_preview',
  })
  if (previews.length > 80) previews.splice(0, previews.length - 80)

  console.info(
    `[DEV-ONLY WHATSAPP — PREVIEW CACHED] To=+${cleanPhone} Template=${params.templateKey}${
      params.orderNumber ? ` Order=${params.orderNumber}` : ''
    }`,
  )
  return { ok: true, mode: 'dev_preview' }
}
