import type { SerializedCategory, SerializedProduct } from './cache'

export function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
      prev = temp
    }
  }
  return dp[n]
}

function tokenMatchesHaystack(token: string, words: string[], fullText: string): number {
  if (fullText.includes(token)) return 10
  let best = 0
  for (const word of words) {
    if (word.startsWith(token)) return 8
    if (token.length >= 4 && Math.abs(word.length - token.length) <= 2) {
      const dist = levenshtein(token, word)
      if (dist <= 1) best = Math.max(best, 6)
      else if (dist === 2 && token.length >= 6) best = Math.max(best, 4)
    }
  }
  return best
}

export function scoreProductMatch(product: SerializedProduct, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return 1

  const tokens = q.split(/\s+/).filter(Boolean)
  const titleText = product.title.toLowerCase()
  const fullText = [
    product.title,
    product.shortDescription,
    product.brand?.name ?? '',
    product.category?.name ?? '',
    product.tags.join(' '),
    product.variants.map((v) => `${v.sku} ${v.optionColor} ${v.optionEdition}`).join(' '),
  ]
    .join(' ')
    .toLowerCase()
  const words = fullText.split(/[^a-z0-9]+/).filter((w) => w.length >= 2)

  let totalScore = 0
  for (const token of tokens) {
    const tokenScore = tokenMatchesHaystack(token, words, fullText)
    if (tokenScore === 0) return 0
    totalScore += tokenScore
    if (titleText.includes(token)) totalScore += 6
  }
  return totalScore
}

export interface ProductFilterQuery {
  q?: string
  category?: string
  collection?: string
  brand?: string
  color?: string
  edition?: string
  minPrice?: number
  maxPrice?: number
  minRating?: number
  inStock?: boolean
  codOnly?: boolean
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popularity' | 'rating'
  page?: number
  limit?: number
}

export function filterAndSortProducts(
  allProducts: SerializedProduct[],
  filters: ProductFilterQuery,
) {
  let scored = allProducts.map((product) => ({
    product,
    score: filters.q ? scoreProductMatch(product, filters.q) : 1,
  }))

  if (filters.q) {
    scored = scored.filter((item) => item.score > 0)
  }

  scored = scored.filter(({ product }) => {
    if (filters.category && product.category?.slug !== filters.category) return false
    if (
      filters.collection &&
      !product.collections.some((c) => c.slug === filters.collection)
    ) {
      return false
    }
    if (filters.brand && product.brand?.slug !== filters.brand) return false
    if (
      filters.color &&
      !product.variants.some(
        (v) => v.optionColor.toLowerCase() === filters.color!.toLowerCase(),
      )
    ) {
      return false
    }
    if (
      filters.edition &&
      !product.variants.some(
        (v) => v.optionEdition.toLowerCase() === filters.edition!.toLowerCase(),
      )
    ) {
      return false
    }
    if (typeof filters.minPrice === 'number' && product.basePrice < filters.minPrice) {
      return false
    }
    if (typeof filters.maxPrice === 'number' && product.basePrice > filters.maxPrice) {
      return false
    }
    if (typeof filters.minRating === 'number' && product.averageRating < filters.minRating) {
      return false
    }
    if (filters.inStock && product.totalStock <= 0) return false
    if (filters.codOnly && !product.codEligible) return false
    return true
  })

  const sort = filters.sort ?? (filters.q ? 'popularity' : 'popularity')
  scored.sort((a, b) => {
    if (filters.q && b.score !== a.score) return b.score - a.score
    switch (sort) {
      case 'price_asc':
        return a.product.basePrice - b.product.basePrice
      case 'price_desc':
        return b.product.basePrice - a.product.basePrice
      case 'rating':
        return b.product.averageRating - a.product.averageRating || b.product.reviewCount - a.product.reviewCount
      case 'newest':
        return new Date(b.product.createdAt).getTime() - new Date(a.product.createdAt).getTime()
      case 'popularity':
      default: {
        const aPop = (a.product.isBestSeller ? 100 : 0) + (a.product.isFeatured ? 40 : 0) + a.product.reviewCount * 10
        const bPop = (b.product.isBestSeller ? 100 : 0) + (b.product.isFeatured ? 40 : 0) + b.product.reviewCount * 10
        return bPop - aPop
      }
    }
  })

  const total = scored.length
  const limit = Math.min(48, Math.max(1, filters.limit ?? 12))
  const page = Math.max(1, filters.page ?? 1)
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const start = (page - 1) * limit
  const items = scored.slice(start, start + limit).map((s) => s.product)

  return {
    items,
    meta: { page, limit, total, totalPages },
  }
}

export function searchCategories(categories: SerializedCategory[], rawQuery: string) {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return categories.slice(0, 5)
  return categories.filter((c) => {
    const text = `${c.name} ${c.description}`.toLowerCase()
    if (text.includes(q)) return true
    return c.name
      .toLowerCase()
      .split(/\s+/)
      .some((w) => q.length >= 4 && levenshtein(q, w) <= 2)
  })
}
