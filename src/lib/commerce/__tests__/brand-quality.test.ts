import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/lib/payload', () => ({
  findBySlug: vi.fn(),
  getPayloadClient: vi.fn(),
}))

import { toProductCardItem, type SerializedProduct } from '@/lib/commerce/cache'

function readSrc(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

describe('De-AI-slop brand credibility & UX checks', () => {
  it('removes decorative Sparkles icon, hardcoded 4.9 fallback, and template headings from HomePage', () => {
    const home = readSrc('src/app/(frontend)/page.tsx')
    expect(home).not.toContain('Sparkles')
    expect(home).not.toContain(': 4.9')
    expect(home).not.toContain('Curated Worlds')
    expect(home).not.toContain('Most Coveted')
    expect(home).not.toContain('Editorial Lookbooks')
    expect(home).not.toContain('India Commerce Assurance Strip')
  })

  it('removes unverified No-Cost EMI claim and strawman Generic Imports table from PDP', () => {
    const pdp = readSrc('src/components/storefront/product-detail-client.tsx')
    expect(pdp).not.toContain('No-Cost EMI')
    expect(pdp).not.toContain('Why NexaStore vs. Generic Imports')
    expect(pdp).not.toContain('Designed to endure daily ritual')
    expect(pdp).toContain('Warranty, Returns & Support')
  })

  it('uses plain store language instead of Objects/100% Secure phrasing in header', () => {
    const header = readSrc('src/components/layout/site-header.tsx')
    expect(header).not.toContain('All Objects')
    expect(header).not.toContain('100% Secure Razorpay')
    expect(header).toContain('Shop All')
    expect(header).toContain('Encrypted Checkout · No Card Data Stored')
  })

  it('projects top functional specs into ProductCardItem via toProductCardItem()', () => {
    const sample: SerializedProduct = {
      id: 'prod-1',
      title: 'Kora Reference ANC Headphones',
      slug: 'kora-reference-anc-headphones',
      shortDescription: '40mm beryllium ANC headphones',
      description: 'Details',
      status: 'active',
      category: { id: 'cat-1', name: 'Audio', slug: 'audio', description: '', image: null },
      brand: { id: 'br-1', name: 'Kora Acoustics', slug: 'kora', description: '' },
      collections: [],
      hsnCode: '8518',
      gstRate: 18,
      codEligible: true,
      isFeatured: true,
      isNewArrival: false,
      isBestSeller: true,
      basePrice: 18999,
      compareAtPrice: 22999,
      totalStock: 10,
      averageRating: 4.8,
      reviewCount: 4,
      warranty: '1 Year NexaStore Warranty',
      returnWindowDays: 14,
      tags: [],
      images: [],
      primaryImage: null,
      specs: [
        { label: 'Driver', value: '40mm Beryllium Dynamic' },
        { label: 'Battery', value: '48 hrs ANC On' },
      ],
      legalMetrology: {
        countryOfOrigin: 'India',
        manufacturerName: 'NexaStore Retail Pvt. Ltd.',
        manufacturerAddress: 'Bengaluru',
        netQuantity: '1 Unit',
        customerCare: 'concierge@nexastore.in',
      },
      variants: [],
      createdAt: '2026-12-01T00:00:00.000Z',
    }

    const card = toProductCardItem(sample)
    expect(card.codEligible).toBe(true)
    expect(card.keySpecs).toEqual(['40mm Beryllium Dynamic', '48 hrs ANC On'])
  })
})
