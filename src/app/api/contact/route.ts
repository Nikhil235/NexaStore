import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { contactSchema } from '@/lib/validation/schemas'
import { getPayloadClient } from '@/lib/payload'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { getCachedStoreSettings } from '@/lib/commerce/cache'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`contact:${ip}`, 8, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many messages sent. Please wait a minute.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = contactSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Please fill out all required fields.',
      422,
      formatZodError(validation.error),
    )
  }

  // Silently accept honeypot bot submissions without persisting
  if (validation.data.website.trim().length > 0) {
    return apiOk({ submitted: true, message: 'Thank you for reaching out.' })
  }

  const [payload, settings] = await Promise.all([
    getPayloadClient(),
    getCachedStoreSettings(),
  ])

  await payload.create({
    collection: 'contact-inquiries',
    overrideAccess: false,
    data: {
      name: validation.data.name,
      email: validation.data.email,
      phone: validation.data.phone || undefined,
      subject: validation.data.subject,
      orderNumber: validation.data.orderNumber || undefined,
      message: validation.data.message,
    },
  })

  return apiOk(
    {
      submitted: true,
      message: `Your inquiry has been received by our ${settings.warehouseCity} concierge team.`,
    },
    null,
    201,
  )
}
