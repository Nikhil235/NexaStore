import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getCachedPageBySlug, getCachedPublishedPages } from '@/lib/commerce/cache'

export async function generateStaticParams() {
  const pages = await getCachedPublishedPages()
  return pages.filter((p) => p.slug !== 'about').map((p) => ({ slug: p.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const page = await getCachedPageBySlug(slug)
  if (!page) return { title: 'Policy Not Found' }
  return {
    title: page.seoTitle || page.title,
    description: page.seoDescription || page.summary,
  }
}

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const page = await getCachedPageBySlug(slug)
  if (!page) notFound()

  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <p className="font-mono text-[11px] tracking-[0.2em] text-muted uppercase">
        Last Updated: {page.lastUpdatedLabel}
      </p>
      <h1 className="mt-2 font-display text-3xl text-ink sm:text-5xl">{page.title}</h1>
      <p className="mt-4 text-sm leading-relaxed text-muted">{page.summary}</p>

      <div className="mt-10 space-y-8 border-t border-hairline pt-8">
        {page.sections.map((sec) => (
          <section key={sec.id}>
            <h2 className="font-display text-2xl text-ink">{sec.heading}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{sec.body}</p>
          </section>
        ))}
      </div>
    </article>
  )
}
