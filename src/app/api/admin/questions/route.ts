import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'

const patchQuestionSchema = z.object({
  id: z.string().min(1),
  answer: z.string().trim().min(2).max(1000).optional(),
  status: z.enum(['pending', 'published', 'rejected']),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'reviews:moderate')) {
    return apiError('FORBIDDEN', 'Support/Moderation permissions required.', 403)
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'product-questions',
    overrideAccess: true,
    depth: 1,
    limit: 50,
    sort: '-createdAt',
  })

  return apiOk({ questions: res.docs })
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'reviews:moderate')) {
    return apiError('FORBIDDEN', 'Support/Moderation permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = patchQuestionSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid Q&A update.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const updated = await payload.update({
    collection: 'product-questions',
    id: validation.data.id,
    overrideAccess: true,
    data: {
      ...(validation.data.answer !== undefined ? { answer: validation.data.answer } : {}),
      ...(validation.data.answer ? { answeredBy: user.name, answeredAt: new Date().toISOString() } : {}),
      status: validation.data.status,
    },
  })

  return apiOk({ question: updated })
}
