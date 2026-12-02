import crypto from 'crypto'
import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { buildEmailStoreContext, sendTransactionalEmail } from '@/lib/commerce/email'
import { renderPasswordResetEmail } from '@/lib/commerce/email-templates'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`auth:forgot:${ip}`, 8, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Please wait before requesting another reset link.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = schema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Enter a valid email address.',
      422,
      formatZodError(validation.error),
    )
  }

  try {
    const payload = await getPayloadClient()
    const token = await payload.forgotPassword({
      collection: 'users',
      data: { email: validation.data.email },
      disableEmail: true,
    })
    if (token) {
      let requestOrigin = ''
      try {
        requestOrigin = new URL(request.url).origin
      } catch {
        requestOrigin = ''
      }
      const storeCtx = await buildEmailStoreContext(requestOrigin)
      const base = (storeCtx.siteUrl || requestOrigin || 'http://localhost:3000').replace(/\/$/, '')
      const resetUrl = `${base}/forgot-password?token=${encodeURIComponent(String(token))}`
      const tokenHash = crypto
        .createHash('sha256')
        .update(String(token))
        .digest('hex')
        .slice(0, 16)
      const rendered = renderPasswordResetEmail({
        resetUrl,
        expiresInMinutes: 60,
        store: storeCtx,
      })

      await sendTransactionalEmail({
        to: validation.data.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: `password-reset:${tokenHash}`,
        eventType: 'password_reset',
      })
    }
  } catch {
    // Never reveal whether an email exists
  }

  return apiOk({
    message:
      'If an account exists for that email address, password reset instructions have been dispatched.',
  })
}
