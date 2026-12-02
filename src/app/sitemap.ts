import type { MetadataRoute } from 'next'
import {
  getCachedActiveProducts,
  getCachedCategories,
  getCachedCollections,
  getCachedPublishedPages,
} from '@/lib/commerce/cache'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')
  const [products, categories, collections, pages] = await Promise.all([
    getCachedActiveProducts(),
    getCachedCategories(),
    getCachedCollections(),
    getCachedPublishedPages(),
  ])

  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${baseUrl}/products`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/contact`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/faq`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/orders/track`, changeFrequency: 'monthly', priority: 0.5 },
  ]

  const productEntries: MetadataRoute.Sitemap = products.map((p) => ({
    url: `${baseUrl}/products/${p.slug}`,
    lastModified: p.createdAt,
    changeFrequency: 'weekly',
    priority: 0.85,
  }))

  const categoryEntries: MetadataRoute.Sitemap = categories.map((c) => ({
    url: `${baseUrl}/categories/${c.slug}`,
    changeFrequency: 'weekly',
    priority: 0.8,
  }))

  const collectionEntries: MetadataRoute.Sitemap = collections.map((c) => ({
    url: `${baseUrl}/collections/${c.slug}`,
    changeFrequency: 'weekly',
    priority: 0.75,
  }))

  const policyEntries: MetadataRoute.Sitemap = pages
    .filter((p) => p.slug !== 'about')
    .map((p) => ({
      url: `${baseUrl}/policies/${p.slug}`,
      changeFrequency: 'monthly',
      priority: 0.4,
    }))

  return [
    ...staticEntries,
    ...productEntries,
    ...categoryEntries,
    ...collectionEntries,
    ...policyEntries,
  ]
}
