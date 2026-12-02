import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { adminCouponSchema } from '@/lib/validation/schemas'
import { writeAuditLog } from '@/lib/commerce/audit'

const patchCouponSchema = adminCouponSchema.partial().extend({
  id: z.string().min(1),
})

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'coupons:manage')) {
    return apiError('FORBIDDEN', 'Coupon permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 50) || 50))

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'coupons',
    user: user as never,
    overrideAccess: false,
    sort: '-createdAt',
    page,
    limit,
    depth: 1,
    ...(q
      ? {
          where: {
            or: [{ code: { contains: q.toUpperCase() } }, { description: { contains: q } }],
          },
        }
      : {}),
  })

  return apiOk(
    { coupons: res.docs },
    {
      page: res.page ?? page,
      limit: res.limit ?? limit,
      total: res.totalDocs,
      totalDocs: res.totalDocs,
      totalPages: res.totalPages,
    },
  )
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'coupons:manage')) {
    return apiError('FORBIDDEN', 'Coupon permissions required.', 403)
  }
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = adminCouponSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid coupon data.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const created = await payload.create({
    collection: 'coupons',
    user: user as never,
    overrideAccess: false,
    data: {
      ...validation.data,
      maxDiscountAmount: validation.data.maxDiscountAmount ?? undefined,
      maxUses: validation.data.maxUses ?? undefined,
      startsAt: validation.data.startsAt || undefined,
      expiresAt: validation.data.expiresAt || undefined,
    },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'coupon.create',
    entityType: 'coupons',
    entityId: validation.data.code,
    summary: `Created coupon ${validation.data.code}`,
    after: validation.data,
  })

  return apiOk({ coupon: created }, null, 201)
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'coupons:manage')) {
    return apiError('FORBIDDEN', 'Coupon permissions required.', 403)
  }
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = patchCouponSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid coupon update.', 422, formatZodError(validation.error))
  }

  const { id, ...fields } = validation.data
  const payload = await getPayloadClient()
  const before = (await payload.findByID({
    collection: 'coupons',
    id,
    user: user as never,
    overrideAccess: false,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const updateData: Record<string, unknown> = {}
  if (fields.code !== undefined) updateData.code = fields.code
  if (fields.description !== undefined) updateData.description = fields.description
  if (fields.type !== undefined) updateData.type = fields.type
  if (fields.value !== undefined) updateData.value = fields.value
  if (fields.maxDiscountAmount !== undefined) {
    updateData.maxDiscountAmount = fields.maxDiscountAmount ?? null
  }
  if (fields.minOrderAmount !== undefined) updateData.minOrderAmount = fields.minOrderAmount
  if (fields.maxUses !== undefined) updateData.maxUses = fields.maxUses ?? null
  if (fields.startsAt !== undefined) updateData.startsAt = fields.startsAt || null
  if (fields.expiresAt !== undefined) updateData.expiresAt = fields.expiresAt || null
  if (fields.isActive !== undefined) updateData.isActive = fields.isActive

  const updated = await payload.update({
    collection: 'coupons',
    id,
    user: user as never,
    overrideAccess: false,
    data: updateData,
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: Object.keys(updateData).length === 1 && 'isActive' in updateData ? 'coupon.toggle' : 'coupon.update',
    entityType: 'coupons',
    entityId: String(before.code ?? id),
    summary: `Updated coupon ${String(before.code ?? id)}`,
    before: {
      code: before.code,
      type: before.type,
      value: before.value,
      isActive: before.isActive,
    },
    after: updateData,
  })

  return apiOk({ coupon: updated })
}

export async function DELETE(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'coupons:manage')) {
    return apiError('FORBIDDEN', 'Coupon permissions required.', 403)
  }
  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return apiError('MISSING_ID', 'Coupon id required.', 400)

  const payload = await getPayloadClient()
  await payload.delete({
    collection: 'coupons',
    id,
    user: user as never,
    overrideAccess: false,
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'coupon.delete',
    entityType: 'coupons',
    entityId: id,
    summary: `Deleted coupon ${id}`,
  })

  return apiOk({ deleted: true })
}
