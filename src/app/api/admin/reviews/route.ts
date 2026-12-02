import { z } from 'zod'
import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'
import { CACHE_TAGS, safeRevalidatePath, safeRevalidateTag } from '@/hooks/revalidate'

const patchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['pending', 'approved', 'rejected']),
})

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'reviews:moderate')) {
    return apiError('FORBIDDEN', 'Review moderation permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status')
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 30) || 30))

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'reviews',
    user: user as never,
    overrideAccess: false,
    depth: 1,
    sort: '-createdAt',
    page,
    limit,
    ...(status && status !== 'all' ? { where: { status: { equals: status } } } : {}),
  })

  return apiOk(
    { reviews: res.docs },
    {
      page: res.page ?? page,
      limit: res.limit ?? limit,
      total: res.totalDocs,
      totalDocs: res.totalDocs,
      totalPages: res.totalPages,
    },
  )
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'reviews:moderate')) {
    return apiError('FORBIDDEN', 'Review moderation permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response
  const validation = patchSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid moderation payload.', 422)
  }

  const payload = await getPayloadClient()
  const before = (await payload.findByID({
    collection: 'reviews',
    id: validation.data.id,
    user: user as never,
    overrideAccess: false,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const updated = await payload.update({
    collection: 'reviews',
    id: validation.data.id,
    user: user as never,
    overrideAccess: false,
    data: { status: validation.data.status },
  })

  safeRevalidateTag(CACHE_TAGS.PRODUCTS_LIST)
  safeRevalidatePath('/products')

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'review.moderate',
    entityType: 'reviews',
    entityId: validation.data.id,
    summary: `Set review ${validation.data.id} status from ${before.status} to ${validation.data.status}`,
    before: { status: before.status },
    after: { status: validation.data.status },
  })

  return apiOk({ review: updated })
}
