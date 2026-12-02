import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to view your orders.', 401)
  }
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'orders',
    user: user as never,
    overrideAccess: false,
    where: { user: { equals: user.id } },
    sort: '-placedAt',
    limit: 50,
    depth: 0,
  })
  return apiOk({ orders: res.docs }, { total: res.totalDocs })
}
