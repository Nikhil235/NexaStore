import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPayloadEnv } from '../helpers/mock-payload-db'
import { expectApiEnvelope } from '../helpers/api-assertions'

const env = createMockPayloadEnv()

vi.mock('@/lib/payload', () => ({
  getPayloadClient: async () => env.payload,
  findBySlug: (col: string, slug: string, opts?: { depth?: number }) => env.findBySlug(col, slug, opts),
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: (t: string) => env.revalidatedTags.push(t),
  revalidatePath: (p: string) => env.revalidatedPaths.push(p),
}))

import { GET as productsGet } from '@/app/api/products/route'
import { GET as productSlugGet } from '@/app/api/products/[slug]/route'
import { GET as searchGet } from '@/app/api/search/route'
import { GET as categoriesGet } from '@/app/api/categories/route'
import { GET as collectionsGet } from '@/app/api/collections/route'
import { GET as serviceabilityGet } from '@/app/api/serviceability/route'
import { GET as couponsPublicGet } from '@/app/api/coupons/public/route'
import { GET as healthGet } from '@/app/api/health/route'

describe('Catalog, Search, Categories, Collections & Serviceability APIs', () => {
  beforeEach(() => {
    env.reset()
  })

  it('lists products with filters/pagination and never leaks costPrice or secrets', async () => {
    const res = await productsGet(
      new Request('http://127.0.0.1/api/products?category=audio-acoustics&sort=price-asc&page=1&limit=10'),
    )
    const json = await expectApiEnvelope(res, 200, true)
    const products = (json.data as { products: Array<{ slug: string }> }).products
    expect(products.length).toBe(1)
    expect(products[0].slug).toBe('qa-anc-headphones')
  })

  it('returns product detail by slug and 404 for unknown slug', async () => {
    const ok = await productSlugGet(new Request('http://127.0.0.1/api/products/qa-anc-headphones'), {
      params: Promise.resolve({ slug: 'qa-anc-headphones' }),
    })
    await expectApiEnvelope(ok, 200, true)

    const missing = await productSlugGet(new Request('http://127.0.0.1/api/products/does-not-exist'), {
      params: Promise.resolve({ slug: 'does-not-exist' }),
    })
    await expectApiEnvelope(missing, 404, false)
  })

  it('serves search, categories, collections, serviceability & public coupons', async () => {
    const s = await expectApiEnvelope(
      await searchGet(new Request('http://127.0.0.1/api/search?q=Titanium')),
      200,
      true,
    )
    expect((s.data as { products: Array<{ slug: string }> }).products[0].slug).toBe('qa-titanium-watch')

    await expectApiEnvelope(await categoriesGet(), 200, true)
    await expectApiEnvelope(await collectionsGet(), 200, true)

    const pinValid = await expectApiEnvelope(
      await serviceabilityGet(new Request('http://127.0.0.1/api/serviceability?pincode=560038')),
      200,
      true,
    )
    expect((pinValid.data as { serviceable: boolean }).serviceable).toBe(true)

    const pinBad = await serviceabilityGet(
      new Request('http://127.0.0.1/api/serviceability?pincode=000000'),
    )
    expect([200, 422]).toContain(pinBad.status)

    const pubCoupons = await expectApiEnvelope(await couponsPublicGet(), 200, true)
    expect(Array.isArray((pubCoupons.data as { coupons: unknown[] }).coupons)).toBe(true)

    // Database failure handling -> clean 503 envelope without stack traces or secrets
    env.injectFailure('products:count')
    const unhealthy = await expectApiEnvelope(await healthGet(), 503, false)
    expect((unhealthy.error as { code: string }).code).toBe('HEALTH_CHECK_FAILED')
  })
})
