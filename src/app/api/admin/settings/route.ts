import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'
import { gstinSchema } from '@/lib/validation/schemas'

const storeSettingsSchema = z
  .object({
    storeName: z.string().trim().min(2).max(100),
    tagline: z.string().trim().max(200).optional().default(''),
    supportEmail: z.string().trim().email('Valid support email required'),
    supportPhone: z.string().trim().min(6).max(30),
    warehouseCity: z.string().trim().min(2).max(80),
    warehouseState: z.string().trim().min(2).max(80),
    storeGstin: gstinSchema,
    warehouseAddress: z.string().trim().min(6).max(300),
    currency: z.string().trim().min(3).max(6).default('INR'),
    currencySymbol: z.string().trim().min(1).max(4).default('₹'),
    defaultGstRate: z.coerce.number().min(0).max(28),
    freeShippingThreshold: z.coerce.number().min(0),
    standardShippingFee: z.coerce.number().min(0),
    expressShippingFee: z.coerce.number().min(0),
    standardEtaDays: z.string().trim().min(2).max(60),
    expressEtaDays: z.string().trim().min(2).max(60),
    codEnabled: z.boolean(),
    codFee: z.coerce.number().min(0),
    codMinOrder: z.coerce.number().min(0),
    codMaxOrder: z.coerce.number().min(0),
    reservationTtlMinutes: z.coerce.number().int().min(5).max(120),
    allowGuestCheckout: z.boolean(),
    restoreInventoryOnRefund: z.boolean(),
  })
  .partial()
  .refine(
    (d) =>
      d.codMinOrder === undefined ||
      d.codMaxOrder === undefined ||
      d.codMinOrder <= d.codMaxOrder,
    { message: 'COD minimum order cannot exceed COD maximum order', path: ['codMinOrder'] },
  )

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'settings:manage')) {
    return apiError('FORBIDDEN', 'Settings permissions required.', 403)
  }
  const payload = await getPayloadClient()
  const [storeSettings, homeContent] = await Promise.all([
    payload.findGlobal({ slug: 'store-settings', overrideAccess: true }),
    payload.findGlobal({ slug: 'home-content', overrideAccess: true }),
  ])
  return apiOk({ storeSettings, homeContent })
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'settings:manage')) {
    return apiError('FORBIDDEN', 'Settings permissions required.', 403)
  }
  const parsedBody = await parseJsonBody<{
    target: 'store-settings' | 'home-content'
    data: Record<string, unknown>
  }>(request)
  if (!parsedBody.ok) return parsedBody.response

  const { target, data } = parsedBody.body
  if (target !== 'store-settings' && target !== 'home-content') {
    return apiError('INVALID_TARGET', 'Target must be store-settings or home-content.', 400)
  }

  let validatedData = data
  if (target === 'store-settings') {
    const validation = storeSettingsSchema.safeParse(data)
    if (!validation.success) {
      return apiError(
        'VALIDATION_ERROR',
        'Invalid store settings payload.',
        422,
        formatZodError(validation.error),
      )
    }
    validatedData = validation.data as Record<string, unknown>
  }

  const payload = await getPayloadClient()
  const before = (await payload.findGlobal({
    slug: target,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const updated = await payload.updateGlobal({
    slug: target,
    user: user as never,
    overrideAccess: false,
    data: validatedData,
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: `${target}.update`,
    entityType: 'globals',
    entityId: target,
    summary: `Updated ${target} global configuration`,
    before:
      target === 'store-settings'
        ? {
            storeName: before.storeName,
            storeGstin: before.storeGstin,
            freeShippingThreshold: before.freeShippingThreshold,
            codEnabled: before.codEnabled,
            reservationTtlMinutes: before.reservationTtlMinutes,
          }
        : undefined,
    after: validatedData,
  })

  return apiOk({ [target]: updated })
}
