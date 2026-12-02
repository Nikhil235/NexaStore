import { apiOk } from '@/lib/api-response'
import { getCachedCategories } from '@/lib/commerce/cache'

export async function GET() {
  const categories = await getCachedCategories()
  return apiOk({ categories }, { total: categories.length })
}
