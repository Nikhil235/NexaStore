import type { Where } from 'payload'
import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'orders:read')) {
    return apiError('FORBIDDEN', 'Order read permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status')
  const paymentStatus = searchParams.get('paymentStatus')
  const paymentMethod = searchParams.get('paymentMethod')
  const q = searchParams.get('q')?.trim()
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 20) || 20))

  const conditions: Where[] = []
  if (status && status !== 'all') {
    conditions.push({ status: { equals: status } })
  }
  if (paymentStatus && paymentStatus !== 'all') {
    conditions.push({ paymentStatus: { equals: paymentStatus } })
  }
  if (paymentMethod && paymentMethod !== 'all') {
    conditions.push({ paymentMethod: { equals: paymentMethod } })
  }
  if (q) {
    conditions.push({
      or: [
        { orderNumber: { contains: q } },
        { email: { contains: q } },
        { invoiceNumber: { contains: q } },
        { phone: { contains: q } },
      ],
    })
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'orders',
    user: user as never,
    overrideAccess: false,
    sort: '-placedAt',
    page,
    limit,
    depth: 0,
    ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
  })

  return apiOk(
    { orders: res.docs },
    {
      page: res.page ?? page,
      limit: res.limit ?? limit,
      total: res.totalDocs,
      totalDocs: res.totalDocs,
      totalPages: res.totalPages,
    },
  )
}
