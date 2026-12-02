import { z } from 'zod'
import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { getCachedActiveProducts } from '@/lib/commerce/cache'

const schema = z.object({
  productId: z.string().min(1),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiOk({ wishlistIds: [], products: [] })
  }
  const ids = (user.wishlist ?? []).map((item) =>
    typeof item === 'string' ? item : item.id,
  )
  const allProducts = await getCachedActiveProducts()
  const products = allProducts.filter((p) => ids.includes(p.id))
  return apiOk({ wishlistIds: ids, products })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to save items to your wishlist.', 401)
  }
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response
  const validation = schema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Product ID is required.', 422)
  }

  const currentIds = (user.wishlist ?? []).map((item) =>
    typeof item === 'string' ? item : item.id,
  )
  const exists = currentIds.includes(validation.data.productId)
  const nextIds = exists
    ? currentIds.filter((id) => id !== validation.data.productId)
    : [...currentIds, validation.data.productId]

  const payload = await getPayloadClient()
  await payload.update({
    collection: 'users',
    id: user.id,
    user: user as never,
    overrideAccess: false,
    data: { wishlist: nextIds },
  })

  return apiOk({ wishlistIds: nextIds, added: !exists })
}
