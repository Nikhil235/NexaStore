export type EcommerceEventName =
  | 'view_item'
  | 'add_to_cart'
  | 'begin_checkout'
  | 'purchase'

const CONSENT_KEY = 'nexastore_consent_v1'

export function hasAnalyticsConsent(): boolean {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(CONSENT_KEY) === 'accepted'
}

export function setAnalyticsConsent(value: 'accepted' | 'essential_only') {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(CONSENT_KEY, value)
}

export function getAnalyticsConsentChoice(): 'accepted' | 'essential_only' | null {
  if (typeof window === 'undefined') return null
  const val = window.localStorage.getItem(CONSENT_KEY)
  if (val === 'accepted' || val === 'essential_only') return val
  return null
}

export function clearAnalyticsConsentChoice() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(CONSENT_KEY)
}

export function trackEcommerceEvent(
  event: EcommerceEventName,
  payload: {
    currency?: string
    value?: number
    orderNumber?: string
    items?: Array<{ id: string; name: string; price?: number; quantity?: number }>
  },
) {
  if (typeof window === 'undefined') return
  if (!hasAnalyticsConsent()) return

  const w = window as unknown as {
    gtag?: (...args: unknown[]) => void
    fbq?: (...args: unknown[]) => void
  }

  try {
    if (typeof w.gtag === 'function') {
      w.gtag('event', event, {
        currency: payload.currency ?? 'INR',
        value: payload.value ?? 0,
        transaction_id: payload.orderNumber,
        items: (payload.items ?? []).map((item) => ({
          item_id: item.id,
          item_name: item.name,
          price: item.price ?? 0,
          quantity: item.quantity ?? 1,
        })),
      })
    }

    if (typeof w.fbq === 'function') {
      const fbMap: Record<EcommerceEventName, string> = {
        view_item: 'ViewContent',
        add_to_cart: 'AddToCart',
        begin_checkout: 'InitiateCheckout',
        purchase: 'Purchase',
      }
      w.fbq('track', fbMap[event], {
        currency: payload.currency ?? 'INR',
        value: payload.value ?? 0,
        content_ids: (payload.items ?? []).map((i) => i.id),
      })
    }
  } catch {
    // Non-fatal analytics hook
  }
}
