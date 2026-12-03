'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import Script from 'next/script'
import Link from 'next/link'
import { ShieldCheck, X } from 'lucide-react'
import {
  getAnalyticsConsentChoice,
  setAnalyticsConsent,
} from '@/lib/commerce/analytics-client'
import { captureAttributionFromWindow } from '@/lib/commerce/utm'

export function AnalyticsAndConsent({
  gaId,
  metaPixelId,
}: {
  gaId?: string
  metaPixelId?: string
}) {
  const pathname = usePathname()
  const [choice, setChoice] = useState<'accepted' | 'essential_only' | null>('essential_only')
  const [bannerVisible, setBannerVisible] = useState(false)
  const isPdp = Boolean(pathname?.startsWith('/products/') && pathname !== '/products')

  useEffect(() => {
    captureAttributionFromWindow()
    const saved = getAnalyticsConsentChoice()
    setChoice(saved)
    if (!saved) {
      setBannerVisible(true)
    }
  }, [])

  const handleChoose = (next: 'accepted' | 'essential_only') => {
    setAnalyticsConsent(next)
    setChoice(next)
    setBannerVisible(false)
  }

  return (
    <>
      {choice === 'accepted' && gaId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
            strategy="afterInteractive"
          />
          <Script id="nexa-ga4-init" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} window.gtag = gtag; gtag('js', new Date()); gtag('config', '${gaId}');`}
          </Script>
        </>
      )}

      {choice === 'accepted' && metaPixelId && (
        <Script id="nexa-meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${metaPixelId}');fbq('track','PageView');`}
        </Script>
      )}

      {bannerVisible && (
        <div
          role="region"
          aria-label="Privacy and cookie preferences"
          className={`no-print fixed right-3 left-3 z-40 mx-auto max-w-2xl rounded-2xl border border-hairline bg-surface/95 p-4 shadow-xl backdrop-blur-md sm:right-4 sm:left-4 sm:flex sm:items-center sm:justify-between sm:gap-4 ${
            isPdp ? 'bottom-20 lg:bottom-4' : 'bottom-4'
          }`}
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
            <div className="text-xs leading-relaxed text-muted">
              <strong className="font-medium text-ink">DPDP Privacy Control:</strong> We use essential
              cookies for your bag and GST checkout. Optional analytics only load with your consent.{' '}
              <Link href="/policies/privacy-policy" className="underline hover:text-ink">
                Privacy Policy
              </Link>
              .
            </div>
          </div>
          <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2 sm:mt-0">
            <button
              type="button"
              onClick={() => handleChoose('essential_only')}
              className="rounded-full border border-hairline bg-canvas px-3.5 py-1.5 text-[11px] font-medium text-ink transition hover:border-ink"
            >
              Essential Only
            </button>
            <button
              type="button"
              onClick={() => handleChoose('accepted')}
              className="rounded-full bg-ink px-4 py-1.5 text-[11px] font-medium text-canvas transition hover:opacity-90"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={() => handleChoose('essential_only')}
              aria-label="Dismiss privacy banner"
              className="rounded-full p-1 text-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
