import { apiError, apiOk } from '@/lib/api-response'
import { getCachedProductBySlug } from '@/lib/commerce/cache'

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params
  const data = await getCachedProductBySlug(slug)
  if (!data) {
    return apiError('NOT_FOUND', 'Product not found.', 404)
  }
  return apiOk(data)
}
