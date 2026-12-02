export interface UtmAttribution {
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  utmTerm?: string
  utmContent?: string
  referrer?: string
  landingPath?: string
}

const UTM_STORAGE_KEY = 'nexastore_attribution_v1'

export function captureAttributionFromWindow(): UtmAttribution | null {
  if (typeof window === 'undefined') return null
  try {
    const url = new URL(window.location.href)
    const utmSource = url.searchParams.get('utm_source')?.trim() || ''
    const utmMedium = url.searchParams.get('utm_medium')?.trim() || ''
    const utmCampaign = url.searchParams.get('utm_campaign')?.trim() || ''
    const utmTerm = url.searchParams.get('utm_term')?.trim() || ''
    const utmContent = url.searchParams.get('utm_content')?.trim() || ''

    const existingRaw = window.sessionStorage.getItem(UTM_STORAGE_KEY)
    const existing = existingRaw ? (JSON.parse(existingRaw) as UtmAttribution) : {}

    const next: UtmAttribution = {
      utmSource: utmSource || existing.utmSource,
      utmMedium: utmMedium || existing.utmMedium,
      utmCampaign: utmCampaign || existing.utmCampaign,
      utmTerm: utmTerm || existing.utmTerm,
      utmContent: utmContent || existing.utmContent,
      referrer: existing.referrer || (document.referrer ? document.referrer.slice(0, 280) : undefined),
      landingPath: existing.landingPath || `${window.location.pathname}${window.location.search}`.slice(0, 220),
    }

    window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(next))
    return next
  } catch {
    return null
  }
}

export function readStoredAttribution(): UtmAttribution | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as UtmAttribution
    if (
      !parsed.utmSource &&
      !parsed.utmMedium &&
      !parsed.utmCampaign &&
      !parsed.referrer &&
      !parsed.landingPath
    ) {
      return undefined
    }
    return parsed
  } catch {
    return undefined
  }
}
