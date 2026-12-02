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

import { serializeMedia } from '../cache'

describe('serializeMedia cache-busting versioning', () => {
  it('returns null for nullish or incomplete media objects', () => {
    expect(serializeMedia(null)).toBeNull()
    expect(serializeMedia(undefined)).toBeNull()
    expect(serializeMedia('not-an-object')).toBeNull()
    expect(serializeMedia({ id: '1', url: '' })).toBeNull()
  })

  it('appends ?v=<epoch>-<filesize> for /api/media/file/... URLs', () => {
    const iso = '2026-12-02T05:10:00.000Z'
    const epoch = String(Date.parse(iso))
    const media = serializeMedia({
      id: 'm1',
      url: '/api/media/file/nexastore-hero-studio.png',
      alt: 'Studio hero setup',
      width: 1600,
      height: 1066,
      updatedAt: iso,
      filesize: 3316082,
    })

    expect(media).toEqual({
      id: 'm1',
      url: `/api/media/file/nexastore-hero-studio.png?v=${epoch}-3316082`,
      alt: 'Studio hero setup',
      width: 1600,
      height: 1066,
    })
  })

  it('uses &v= when the URL already has a query string', () => {
    const media = serializeMedia({
      id: 'm2',
      url: '/api/media/file/item.png?foo=1',
      filesize: 12345,
    })
    expect(media?.url).toBe('/api/media/file/item.png?foo=1&v=12345')
  })

  it('does not duplicate v= if already present in the URL', () => {
    const media = serializeMedia({
      id: 'm3',
      url: '/api/media/file/item.png?v=existing',
      updatedAt: '2026-12-02T05:10:00.000Z',
      filesize: 99999,
    })
    expect(media?.url).toBe('/api/media/file/item.png?v=existing')
  })

  it('produces a different URL when filesize or updatedAt changes', () => {
    const oldMedia = serializeMedia({
      id: 'm4',
      url: '/api/media/file/cat-audio-acoustics.png',
      updatedAt: '2026-12-01T10:00:00.000Z',
      filesize: 10209,
    })
    const newMedia = serializeMedia({
      id: 'm4',
      url: '/api/media/file/cat-audio-acoustics.png',
      updatedAt: '2026-12-02T05:10:00.000Z',
      filesize: 2161429,
    })

    expect(oldMedia?.url).not.toBe(newMedia?.url)
  })
})
