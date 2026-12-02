import { apiOk } from '@/lib/api-response'
import { getCachedActiveProducts } from '@/lib/commerce/cache'
import { filterAndSortProducts } from '@/lib/commerce/search'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const allProducts = await getCachedActiveProducts()

  const minPriceRaw = searchParams.get('minPrice')
  const maxPriceRaw = searchParams.get('maxPrice')
  const minRatingRaw = searchParams.get('minRating')
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')

  const result = filterAndSortProducts(allProducts, {
    q: searchParams.get('q') || undefined,
    category: searchParams.get('category') || undefined,
    collection: searchParams.get('collection') || undefined,
    brand: searchParams.get('brand') || undefined,
    color: searchParams.get('color') || undefined,
    edition: searchParams.get('edition') || undefined,
    minPrice: minPriceRaw ? Number(minPriceRaw) : undefined,
    maxPrice: maxPriceRaw ? Number(maxPriceRaw) : undefined,
    minRating: minRatingRaw ? Number(minRatingRaw) : undefined,
    inStock: searchParams.get('inStock') === 'true',
    codOnly: searchParams.get('codOnly') === 'true',
    sort: (searchParams.get('sort') as 'newest' | 'price_asc' | 'price_desc' | 'popularity' | 'rating') || 'popularity',
    page: pageRaw ? Number(pageRaw) : 1,
    limit: limitRaw ? Number(limitRaw) : 12,
  })

  return apiOk({ products: result.items }, result.meta)
}
