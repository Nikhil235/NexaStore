import type { Metadata } from 'next'
import { getCachedPageBySlug, getCachedStoreSettings } from '@/lib/commerce/cache'

export const metadata: Metadata = {
  title: 'About NexaStore',
  description: 'Industrial design craft, BIS-certified engineering, and Bengaluru studio fulfillment.',
}

export default async function AboutPage() {
  const [page, settings] = await Promise.all([
    getCachedPageBySlug('about'),
    getCachedStoreSettings(),
  ])

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">
        {settings.warehouseCity}, {settings.warehouseState}
      </p>
      <h1 className="mt-2 font-display text-3xl text-ink sm:text-5xl lg:text-6xl">
        {page?.title || 'About NexaStore'}
      </h1>
      <p className="mt-4 text-base leading-relaxed text-muted">{page?.summary}</p>

      <div className="mt-12 space-y-10 border-t border-hairline pt-10">
        {(page?.sections ?? []).map((sec) => (
          <section key={sec.id}>
            <h2 className="font-display text-3xl text-ink">{sec.heading}</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">{sec.body}</p>
          </section>
        ))}
      </div>

      <div className="mt-14 rounded-3xl border border-hairline bg-surface p-7 text-xs text-muted">
        <p className="font-mono text-[10px] tracking-[0.18em] text-ink uppercase">
          Registered Studio & Fulfillment Center
        </p>
        <p className="mt-2 font-medium text-ink">{settings.warehouseAddress}</p>
        <p className="mt-1 font-mono">
          GSTIN: {settings.storeGstin} · {settings.supportEmail} · {settings.supportPhone}
        </p>
      </div>
    </article>
  )
}
