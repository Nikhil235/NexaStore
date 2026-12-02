import { apiError, apiOk } from '@/lib/api-response'
import { getCachedActiveProducts, getCachedCategories } from '@/lib/commerce/cache'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { filterAndSortProducts, searchCategories } from '@/lib/commerce/search'

export async function GET(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`search:${ip}`, 90, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many search requests.', 429)
  }

  const { searchParams } = new URL(request.url)
  const q = (searchParams.get('q') ?? '').trim()

  const [allProducts, allCategories] = await Promise.all([
    getCachedActiveProducts(),
    getCachedCategories(),
  ])

  const productRes = filterAndSortProducts(allProducts, { q, limit: 6, page: 1 })
  const categories = searchCategories(allCategories, q).slice(0, 4)

  return apiOk({
    query: q,
    products: productRes.items.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      basePrice: p.basePrice,
      categoryName: p.category?.name ?? '',
      image: p.primaryImage,
      inStock: p.totalStock > 0,
    })),
    categories: categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
    })),
  })
}
