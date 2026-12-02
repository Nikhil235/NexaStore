import { apiOk } from '@/lib/api-response'
import { getCachedCollections } from '@/lib/commerce/cache'

export async function GET() {
  const collections = await getCachedCollections()
  return apiOk({ collections }, { total: collections.length })
}
