import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { createCodOtpChallenge } from '@/lib/commerce/cod-otp'
import { buildEmailStoreContext, sendTransactionalEmail } from '@/lib/commerce/email'
import { renderCodOtpEmail } from '@/lib/commerce/email-templates'
import { checkRateLimitAsync, getClientIp } from '@/lib/commerce/rate-limit'
import { sendWhatsAppMessage } from '@/lib/commerce/whatsapp'
import { indianPhoneSchema } from '@/lib/validation/schemas'

const codOtpSchema = z.object({
  phone: indianPhoneSchema,
  email: z.string().trim().email('Valid email required').toLowerCase().optional(),
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = await checkRateLimitAsync(`cod-otp:${ip}`, 5, 120_000)
  if (!rl.allowed) {
    return apiError(
      'RATE_LIMITED',
      `Please wait ${rl.retryAfterSeconds}s before requesting another COD verification code.`,
      429,
    )
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = codOtpSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Enter a valid 10-digit Indian mobile number.', 422, formatZodError(validation.error))
  }

  const { phone, email } = validation.data
  const challenge = createCodOtpChallenge({ phone, email })
  const storeCtx = await buildEmailStoreContext()

  await sendWhatsAppMessage({
    to: phone,
    templateKey: 'cod_otp',
    text: `${challenge.code} is your NexaStore Cash on Delivery verification code (valid 10 min).`,
  })

  if (email) {
    const rendered = renderCodOtpEmail({
      code: challenge.code,
      phone,
      storeInput: storeCtx,
    })
    await sendTransactionalEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      eventType: 'cod_otp',
    })
  }

  const isNonProd = process.env.NODE_ENV !== 'production' || process.env.DEMO_PAYMENTS === 'true'
  return apiOk({
    token: challenge.token,
    expiresAt: challenge.expiresAt,
    message: `6-digit COD verification code sent to ${phone}${email ? ` and ${email}` : ''}.`,
    ...(isNonProd ? { devPreviewCode: challenge.code } : {}),
  })
}
