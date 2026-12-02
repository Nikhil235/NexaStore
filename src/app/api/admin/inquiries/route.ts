import { z } from 'zod'
import type { Where } from 'payload'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'

const patchInquirySchema = z.object({
  id: z.string().min(1),
  status: z.enum(['open', 'in_progress', 'resolved']),
})

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'customers:read')) {
    return apiError('FORBIDDEN', 'Support or admin read permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const status = searchParams.get('status')
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 25) || 25))

  const conditions: Where[] = []
  if (status && status !== 'all') {
    conditions.push({ status: { equals: status } })
  }
  if (q) {
    conditions.push({
      or: [
        { name: { contains: q } },
        { email: { contains: q } },
        { subject: { contains: q } },
        { orderNumber: { contains: q } },
      ],
    })
  }

  const payload = await getPayloadClient()
  const [inqRes, subRes] = await Promise.all([
    payload.find({
      collection: 'contact-inquiries',
      user: user as never,
      overrideAccess: false,
      sort: '-createdAt',
      page,
      limit,
      depth: 0,
      ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
    }),
    payload.find({
      collection: 'newsletter-subscribers',
      user: user as never,
      overrideAccess: false,
      sort: '-createdAt',
      limit: 200,
      depth: 0,
    }),
  ])

  return apiOk(
    {
      inquiries: inqRes.docs,
      subscribers: subRes.docs,
    },
    {
      page: inqRes.page ?? page,
      limit: inqRes.limit ?? limit,
      total: inqRes.totalDocs,
      totalDocs: inqRes.totalDocs,
      totalPages: inqRes.totalPages,
      subscriberCount: subRes.totalDocs,
    },
  )
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (
    !user ||
    (!hasPermission(user.role, 'reviews:moderate') &&
      !hasPermission(user.role, 'customers:manage'))
  ) {
    return apiError('FORBIDDEN', 'Support or admin write permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = patchInquirySchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Invalid inquiry update payload.',
      422,
      formatZodError(validation.error),
    )
  }

  const payload = await getPayloadClient()
  const before = (await payload.findByID({
    collection: 'contact-inquiries',
    id: validation.data.id,
    user: user as never,
    overrideAccess: false,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const updated = await payload.update({
    collection: 'contact-inquiries',
    id: validation.data.id,
    user: user as never,
    overrideAccess: false,
    data: { status: validation.data.status },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'inquiry.status_update',
    entityType: 'contact-inquiries',
    entityId: validation.data.id,
    summary: `Set inquiry "${String(before.subject ?? validation.data.id)}" status from ${String(before.status)} to ${validation.data.status}`,
    before: { status: before.status },
    after: { status: validation.data.status },
  })

  return apiOk({ inquiry: updated })
}
