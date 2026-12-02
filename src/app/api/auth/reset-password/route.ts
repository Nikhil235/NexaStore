import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { getPayloadClient } from '@/lib/payload'

const schema = z.object({
  token: z.string().trim().min(8),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
})

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = schema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid reset token or password.', 422, formatZodError(validation.error))
  }

  try {
    const payload = await getPayloadClient()
    await payload.resetPassword({
      collection: 'users',
      data: {
        token: validation.data.token,
        password: validation.data.password,
      },
      overrideAccess: true,
    })
    return apiOk({ message: 'Your password has been updated. You can now sign in.' })
  } catch {
    return apiError('INVALID_TOKEN', 'This reset link is invalid or has expired.', 400)
  }
}
