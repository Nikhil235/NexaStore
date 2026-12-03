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

import { convertPositionalParamsToPg, getRawSqlClient } from '@/lib/commerce/sql-client'
import {
  buildCloudinaryDeliveryUrl,
  buildCloudinaryPublicId,
} from '@/lib/storage/cloudinary-adapter'
import { serializeMedia, type SerializedProduct } from '@/lib/commerce/cache'
import { filterAndSortProducts } from '@/lib/commerce/search'

describe('PostgreSQL & Cloud Storage migration helpers', () => {
  it('converts positional ? placeholders to PostgreSQL $1..$n safely outside quotes', () => {
    const sql =
      "UPDATE orders SET status = ?, note = 'where is ? question' WHERE id = ? AND status = ?"
    expect(convertPositionalParamsToPg(sql)).toBe(
      "UPDATE orders SET status = $1, note = 'where is ? question' WHERE id = $2 AND status = $3",
    )
  })

  it('adapts pg.Pool query() to RawSqlClient execute() with rowsAffected mapping', async () => {
    const query = vi.fn(async () => ({
      rows: [{ id: 'ord-1', grand_total: 4999 }],
      rowCount: 1,
    }))
    const sqlClient = getRawSqlClient({ db: { pool: { query } } })

    expect(sqlClient).not.toBeNull()
    expect(sqlClient?.dialect).toBe('postgres')

    const res = await sqlClient!.execute({
      sql: 'UPDATE gift_cards SET current_balance = current_balance - ? WHERE id = ? AND is_active = TRUE',
      args: [500, 'gc-1'],
    })

    expect(query).toHaveBeenCalledWith(
      'UPDATE gift_cards SET current_balance = current_balance - $1 WHERE id = $2 AND is_active = TRUE',
      [500, 'gc-1'],
    )
    expect(res.rowsAffected).toBe(1)
    expect(res.rows).toEqual([{ id: 'ord-1', grand_total: 4999 }])
  })

  it('builds deterministic Cloudinary public IDs, HTTPS delivery URLs, and preserves them in serializeMedia', () => {
    expect(buildCloudinaryPublicId('nexastore', 'media', 'studio hero image.png')).toBe(
      'nexastore/media/studio-hero-image',
    )

    const url = buildCloudinaryDeliveryUrl({
      cloudName: 'nexastore-demo',
      folder: 'nexastore',
      filename: 'kora-headphones.webp',
    })
    expect(url).toBe(
      'https://res.cloudinary.com/nexastore-demo/image/upload/nexastore/kora-headphones.webp',
    )

    const serialized = serializeMedia({
      id: 'm-cloud-1',
      url,
      alt: 'Kora Headphones',
      width: 1200,
      height: 1200,
      updatedAt: '2026-12-02T10:00:00.000Z',
      filesize: 240000,
    })

    expect(serialized?.url).toBe(url)
  })

  it('bounds every unstable_cache entry in cache.ts with revalidate TTL and versioned v2 keys', () => {
    const cacheSource = readFileSync(resolve(process.cwd(), 'src/lib/commerce/cache.ts'), 'utf8')
    const cacheCallMatches = cacheSource.match(/unstable_cache\(/g) ?? []
    const revalidateMatches = cacheSource.match(/revalidate:\s*CACHE_REVALIDATE_SECONDS\b/g) ?? []
    const legacyKeyMatches = cacheSource.match(/['"]nexastore-(?!v2-)/g) ?? []

    expect(cacheCallMatches.length).toBeGreaterThanOrEqual(11)
    expect(revalidateMatches.length).toBe(cacheCallMatches.length)
    expect(legacyKeyMatches).toEqual([])
  })

  it('preserves and sorts active products under default catalog parameters without dropping items', () => {
    const makeProduct = (id: string, price: number, isBestSeller: boolean): SerializedProduct => ({
      id,
      title: `Studio Object ${id}`,
      slug: `studio-object-${id}`,
      shortDescription: 'Minimalist audio hardware',
      description: 'Precision machined chassis.',
      status: 'active',
      category: { id: 'cat-1', name: 'Audio & Acoustics', slug: 'audio-acoustics', description: '', image: null },
      brand: { id: 'br-1', name: 'Kora Acoustics', slug: 'kora-acoustics', description: '' },
      collections: [],
      hsnCode: '8518',
      gstRate: 18,
      codEligible: true,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller,
      basePrice: price,
      compareAtPrice: null,
      totalStock: 10,
      averageRating: 4.8,
      reviewCount: isBestSeller ? 5 : 1,
      warranty: '1 Year',
      returnWindowDays: 14,
      tags: ['audio'],
      images: [],
      primaryImage: null,
      specs: [],
      legalMetrology: {
        countryOfOrigin: 'India',
        manufacturerName: 'NexaStore',
        manufacturerAddress: 'Bengaluru',
        netQuantity: '1 Unit',
        customerCare: 'concierge@nexastore.in',
      },
      variants: [],
      createdAt: '2026-12-01T00:00:00.000Z',
    })

    const input = [
      makeProduct('1', 2499, false),
      makeProduct('2', 18999, true),
      makeProduct('3', 9999, false),
    ]

    const result = filterAndSortProducts(input, { sort: 'popularity', page: 1, limit: 12 })
    expect(result.meta.total).toBe(3)
    expect(result.items).toHaveLength(3)
    expect(result.items[0].id).toBe('2')
  })
})
