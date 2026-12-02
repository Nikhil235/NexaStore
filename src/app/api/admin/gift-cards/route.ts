import crypto from 'crypto'
import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { writeAuditLog } from '@/lib/commerce/audit'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'

const createGiftCardSchema = z.object({
  code: z.string().trim().min(4).max(32).toUpperCase().optional(),
  initialBalance: z.coerce.number().int().min(100).max(200_000),
  recipientEmail: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
  recipientName: z.string().trim().max(100).optional(),
  message: z.string().trim().max(300).optional(),
  expiresAt: z.string().optional().nullable(),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'coupons:manage')) {
    return apiError('FORBIDDEN', 'Admin permissions required.', 403)
  }
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'gift-cards',
    overrideAccess: true,
    depth: 0,
    limit: 50,
    sort: '-createdAt',
  })
  return apiOk({ giftCards: res.docs })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'coupons:manage')) {
    return apiError('FORBIDDEN', 'Admin permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = createGiftCardSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid gift card payload.', 422, formatZodError(validation.error))
  }

  const data = validation.data
  const code =
    data.code || `NXGIFT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  const payload = await getPayloadClient()

  const created = await payload.create({
    collection: 'gift-cards',
    overrideAccess: true,
    data: {
      code,
      initialBalance: data.initialBalance,
      currentBalance: data.initialBalance,
      recipientEmail: data.recipientEmail || undefined,
      recipientName: data.recipientName || undefined,
      senderName: user.name,
      message: data.message || undefined,
      isActive: true,
      ...(data.expiresAt ? { expiresAt: data.expiresAt } : {}),
    },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'gift_card.create',
    entityType: 'gift-cards',
    entityId: code,
    summary: `Issued gift card ${code} (₹${data.initialBalance})`,
  })

  return apiOk({ giftCard: created }, null, 201)
}
