import type { Metadata } from 'next'
import { getCachedStoreSettings } from '@/lib/commerce/cache'
import { ContactForm } from '@/components/storefront/contact-form'

export const metadata: Metadata = {
  title: 'Contact Concierge',
  description: 'Reach NexaStore Bengaluru concierge for order support, B2B bulk GST orders, or warranty claims.',
}

export default async function ContactPage() {
  const settings = await getCachedStoreSettings()

  return (
    <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">
            Studio Concierge
          </p>
          <h1 className="font-display text-5xl text-ink">Get in Touch</h1>
          <p className="text-sm leading-relaxed text-muted">
            Questions on B2B GST bulk orders, custom acoustics, warranty service, or pan-India
            delivery? Write to our {settings.warehouseCity} engineering & care desk.
          </p>
          <div className="space-y-2 border-t border-hairline pt-5 font-mono text-xs text-muted">
            <p className="text-ink">{settings.supportEmail}</p>
            <p>{settings.supportPhone}</p>
            <p className="pt-2">{settings.warehouseAddress}</p>
            <p>GSTIN: {settings.storeGstin}</p>
          </div>
        </div>
        <div className="lg:col-span-7">
          <ContactForm />
        </div>
      </div>
    </section>
  )
}
