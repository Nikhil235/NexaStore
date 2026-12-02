import type { Where } from 'payload'
import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'audit:read')) {
    return apiError('FORBIDDEN', 'Audit log read permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const entityType = searchParams.get('entityType')
  const action = searchParams.get('action')?.trim()
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 40) || 40))

  const conditions: Where[] = []
  if (entityType && entityType !== 'all') {
    conditions.push({ entityType: { equals: entityType } })
  }
  if (action) {
    conditions.push({ action: { contains: action } })
  }
  if (q) {
    conditions.push({
      or: [
        { actorEmail: { contains: q } },
        { action: { contains: q } },
        { entityId: { contains: q } },
        { summary: { contains: q } },
      ],
    })
  }

  const payload = await getPayloadClient()
  const [auditRes, webhookRes] = await Promise.all([
    payload.find({
      collection: 'audit-logs',
      user: user as never,
      overrideAccess: false,
      sort: '-createdAt',
      page,
      limit,
      depth: 0,
      ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
    }),
    payload.find({
      collection: 'webhook-events',
      user: user as never,
      overrideAccess: false,
      sort: '-createdAt',
      limit: 50,
      depth: 0,
    }),
  ])

  return apiOk(
    { auditLogs: auditRes.docs, webhookEvents: webhookRes.docs },
    {
      page: auditRes.page ?? page,
      limit: auditRes.limit ?? limit,
      total: auditRes.totalDocs,
      totalDocs: auditRes.totalDocs,
      totalPages: auditRes.totalPages,
    },
  )
}
