import React from "react"
import type { Metadata, Viewport } from "next"
import Script from "next/script"
import { Instrument_Serif, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google"
import { BodyCustomCode, renderHeadCustomCode } from "@/lib/make-custom-code"
import {
  makeSiteSettings,
  sanitizeHtmlAttribute,
} from "@/lib/make-site-settings"
import {
  getCachedCategories,
  getCachedHomeContent,
  getCachedStoreSettings,
} from "@/lib/commerce/cache"
import { StorefrontProvider } from "@/components/providers/storefront-provider"
import { SiteHeader } from "@/components/layout/site-header"
import { SiteFooter } from "@/components/layout/site-footer"
import { HideOnDashboard } from "@/components/layout/hide-on-dashboard"
import { CartDrawer } from "@/components/layout/cart-drawer"
import { SearchOverlay } from "@/components/layout/search-overlay"
import { AnalyticsAndConsent } from "@/components/layout/analytics-and-consent"
import { ThemedToaster } from "@/components/providers/themed-toaster"
import "./styles.css"

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
  display: "swap",
})

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
})

const defaultTitle = "NexaStore — Precision Tech & Modern Essentials | India"
const title = makeSiteSettings.title ?? defaultTitle
const description =
  makeSiteSettings.description ??
  "Architectural audio, CNC-machined desk instruments, wearables, and GaN power curated for India. Automated GST tax invoices, pan-India insured delivery, and COD."
const favicon = makeSiteSettings.icons?.icon ?? "/favicon.svg"
const socialImage = makeSiteSettings.openGraph?.image
const googleAnalyticsId = sanitizeHtmlAttribute(
  makeSiteSettings.analytics?.googleAnalyticsId,
)

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  ),
  title: {
    default: title,
    template: "%s | NexaStore India",
  },
  description,
  robots:
    process.env.ALLOW_SEARCH_INDEXING === 'true' && makeSiteSettings.robots?.index !== false
      ? undefined
      : { follow: false, index: false },
  icons: favicon ? { icon: favicon } : undefined,
  openGraph: {
    type: "website",
    siteName: "NexaStore",
    title,
    description,
    images: socialImage ? [socialImage] : undefined,
  },
  twitter: socialImage
    ? {
        card: "summary_large_image",
        images: [socialImage],
      }
    : undefined,
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const language = sanitizeHtmlAttribute(makeSiteSettings.language) || "en"
  const addBypassLinks = makeSiteSettings.accessibility?.addBypassLinks === true
  const customScripts = makeSiteSettings.customScripts

  const [settings, homeContent, categories] = await Promise.all([
    getCachedStoreSettings(),
    getCachedHomeContent(),
    getCachedCategories(),
  ])

  return (
    <html
      lang={language}
      suppressHydrationWarning
      className={`${instrumentSerif.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {renderHeadCustomCode(customScripts?.headStart, "head-start")}
        {renderHeadCustomCode(customScripts?.headEnd, "head-end")}
      </head>
      <body className="min-h-dvh overflow-x-clip bg-canvas text-ink font-sans antialiased selection:bg-bronze/20 selection:text-ink">
        <BodyCustomCode html={customScripts?.bodyStart} />
        <a className="figma-bypass-link" href="#main-content">
          {addBypassLinks ? "Skip to content" : "Skip to main content"}
        </a>
        <StorefrontProvider>
          <div id="root" tabIndex={-1} className="flex min-h-dvh flex-col overflow-x-clip">
            <SiteHeader
              announcement={homeContent.announcementBarText}
              storeName={settings.storeName}
              categories={categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug }))}
            />
            <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
              {children}
            </main>
            <HideOnDashboard>
              <SiteFooter settings={settings} categories={categories} />
            </HideOnDashboard>
          </div>
          <CartDrawer freeShippingThreshold={settings.freeShippingThreshold} />
          <SearchOverlay />
          <AnalyticsAndConsent
            gaId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || googleAnalyticsId}
            metaPixelId={process.env.NEXT_PUBLIC_META_PIXEL_ID}
          />
          <ThemedToaster />
        </StorefrontProvider>
        {googleAnalyticsId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
              strategy="afterInteractive"
            />
            <Script id="figma-google-analytics" strategy="afterInteractive">
              {`
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', ${JSON.stringify(googleAnalyticsId)});
`}
            </Script>
          </>
        )}
        <BodyCustomCode html={customScripts?.bodyEnd} />
      </body>
    </html>
  )
}
