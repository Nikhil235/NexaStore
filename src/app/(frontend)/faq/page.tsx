import type { Metadata } from 'next'
import { getCachedHomeContent } from '@/lib/commerce/cache'

export const metadata: Metadata = {
  title: 'Frequently Asked Questions',
  description: 'Answers about GST B2B invoicing, pan-India shipping, COD limits, and 14-day returns.',
}

export default async function FaqPage() {
  const home = await getCachedHomeContent()

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">Help Center</p>
      <h1 className="mt-2 font-display text-3xl text-ink sm:text-5xl">Frequently Asked Questions</h1>
      <p className="mt-3 text-sm text-muted">
        Everything about pan-India delivery, GST tax invoices, Cash on Delivery, and warranty care.
      </p>

      <div className="mt-10 space-y-4">
        {home.faqs.map((faq) => (
          <details
            key={faq.id}
            className="group rounded-2xl border border-hairline bg-surface p-6 open:border-ink/40"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] tracking-wider text-bronze uppercase">
                  {faq.category}
                </p>
                <h2 className="mt-1 text-base font-medium text-ink">{faq.question}</h2>
              </div>
              <span className="font-mono text-lg text-muted transition group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-4 border-t border-hairline pt-4 text-sm leading-relaxed text-muted">
              {faq.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  )
}
