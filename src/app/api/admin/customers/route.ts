import { z } from 'zod'
import type { Where } from 'payload'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'
import { extractRelationId } from '@/access/roles'
import { getRawSqlClient } from '@/lib/commerce/sql-client'

const patchCustomerSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['active', 'blocked']).optional(),
  role: z.enum(['customer', 'super_admin', 'admin', 'inventory_manager', 'support_agent']).optional(),
})

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'customers:read')) {
    return apiError('FORBIDDEN', 'Customer read permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const role = searchParams.get('role')
  const status = searchParams.get('status')
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 25) || 25))

  const conditions: Where[] = []
  if (role && role !== 'all') {
    conditions.push({ role: { equals: role } })
  }
  if (status && status !== 'all') {
    conditions.push({ status: { equals: status } })
  }
  if (q) {
    conditions.push({
      or: [{ name: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }],
    })
  }

  const payload = await getPayloadClient()
  const usersRes = await payload.find({
    collection: 'users',
    overrideAccess: true,
    sort: '-createdAt',
    page,
    limit,
    depth: 0,
    ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
  })

  const statsByUser = new Map<string, { orderCount: number; totalSpend: number }>()
  const sqlClient = getRawSqlClient(payload)

  if (sqlClient) {
    const res = await sqlClient.execute({
      sql: `SELECT user_id,
                   COUNT(*) AS order_count,
                   COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refunded','payment_failed') THEN grand_total ELSE 0 END), 0) AS total_spend
            FROM orders
            WHERE user_id IS NOT NULL
            GROUP BY user_id`,
    })
    for (const row of res.rows ?? []) {
      const uid = String(row.user_id ?? '')
      if (!uid) continue
      statsByUser.set(uid, {
        orderCount: Number(row.order_count ?? 0),
        totalSpend: Number(row.total_spend ?? 0),
      })
    }
  } else {
    const ordersRes = await payload.find({
      collection: 'orders',
      overrideAccess: true,
      limit: 1000,
      depth: 0,
    })
    for (const ord of ordersRes.docs as unknown as Array<Record<string, unknown>>) {
      const uid = extractRelationId(ord.user)
      if (!uid) continue
      const key = String(uid)
      const prev = statsByUser.get(key) ?? { orderCount: 0, totalSpend: 0 }
      prev.orderCount += 1
      if (!['cancelled', 'refunded', 'payment_failed'].includes(String(ord.status ?? ''))) {
        prev.totalSpend += Number(ord.grandTotal ?? 0)
      }
      statsByUser.set(key, prev)
    }
  }

  const customers = (usersRes.docs as unknown as Array<Record<string, unknown>>).map((u) => {
    const s = statsByUser.get(String(u.id)) ?? { orderCount: 0, totalSpend: 0 }
    return {
      id: String(u.id),
      name: String(u.name ?? ''),
      email: String(u.email ?? ''),
      phone: String(u.phone ?? ''),
      role: String(u.role ?? 'customer'),
      status: String(u.status ?? 'active'),
      gstin: String(u.gstin ?? ''),
      addressCount: Array.isArray(u.addresses) ? u.addresses.length : 0,
      orderCount: s.orderCount,
      totalSpend: s.totalSpend,
      createdAt: String(u.createdAt ?? ''),
    }
  })

  return apiOk(
    { customers },
    {
      page: usersRes.page ?? page,
      limit: usersRes.limit ?? limit,
      total: usersRes.totalDocs,
      totalDocs: usersRes.totalDocs,
      totalPages: usersRes.totalPages,
    },
  )
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'customers:manage')) {
    return apiError('FORBIDDEN', 'Admin permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = patchCustomerSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid customer update.', 422, formatZodError(validation.error))
  }

  if (validation.data.role && !hasPermission(user.role, 'roles:assign')) {
    return apiError('FORBIDDEN', 'Only Super Admin can change user roles.', 403)
  }
  if (validation.data.id === user.id && validation.data.status === 'blocked') {
    return apiError('INVALID_ACTION', 'You cannot block your own active session.', 400)
  }
  if (
    validation.data.id === user.id &&
    validation.data.role &&
    validation.data.role !== 'super_admin'
  ) {
    return apiError('INVALID_ACTION', 'You cannot demote your own Super Admin role.', 400)
  }

  const payload = await getPayloadClient()
  const before = (await payload.findByID({
    collection: 'users',
    id: validation.data.id,
    user: user as never,
    overrideAccess: false,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const updated = await payload.update({
    collection: 'users',
    id: validation.data.id,
    user: user as never,
    overrideAccess: false,
    data: {
      ...(validation.data.status ? { status: validation.data.status } : {}),
      ...(validation.data.role ? { role: validation.data.role } : {}),
    },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: validation.data.role ? 'user.role_change' : 'user.status_change',
    entityType: 'users',
    entityId: validation.data.id,
    summary: `Updated user ${String(before.email ?? validation.data.id)} (${JSON.stringify({ status: validation.data.status, role: validation.data.role })})`,
    before: { status: before.status, role: before.role },
    after: validation.data,
  })

  return apiOk({ customer: updated })
}
