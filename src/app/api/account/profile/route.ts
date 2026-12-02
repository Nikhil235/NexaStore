import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth, sanitizePublicUser } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { gstinSchema, indianPhoneSchema } from '@/lib/validation/schemas'

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: indianPhoneSchema.optional().or(z.literal('')),
  gstin: gstinSchema.optional().or(z.literal('')),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user) return apiError('UNAUTHORIZED', 'Authentication required.', 401)
  return apiOk({ user: sanitizePublicUser(user) })
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user) return apiError('UNAUTHORIZED', 'Authentication required.', 401)

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = updateProfileSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid profile information.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const updated = (await payload.update({
    collection: 'users',
    id: user.id,
    user: user as never,
    overrideAccess: false,
    data: {
      name: validation.data.name,
      phone: validation.data.phone || undefined,
      gstin: validation.data.gstin || undefined,
    },
  })) as unknown as typeof user

  return apiOk({ user: sanitizePublicUser({ ...user, ...updated }) })
}
