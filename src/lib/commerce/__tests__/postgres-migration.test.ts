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
import { serializeMedia } from '@/lib/commerce/cache'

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
})
