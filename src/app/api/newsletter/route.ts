import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { newsletterSchema } from '@/lib/validation/schemas'
import { getPayloadClient } from '@/lib/payload'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { getCachedStoreSettings } from '@/lib/commerce/cache'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`newsletter:${ip}`, 10, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many requests. Please wait a minute.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = newsletterSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Please enter a valid email address.',
      422,
      formatZodError(validation.error),
    )
  }

  // Silently accept honeypot bot submissions without persisting
  if (validation.data.website.trim().length > 0) {
    return apiOk({ subscribed: true, message: 'Thank you for subscribing.' })
  }

  const [payload, settings] = await Promise.all([
    getPayloadClient(),
    getCachedStoreSettings(),
  ])

  const existing = await payload.find({
    collection: 'newsletter-subscribers',
    overrideAccess: true,
    limit: 1,
    where: { email: { equals: validation.data.email } },
  })

  if (existing.docs.length > 0) {
    return apiOk({
      subscribed: true,
      message: `You are already subscribed to ${settings.storeName} dispatches.`,
    })
  }

  await payload.create({
    collection: 'newsletter-subscribers',
    overrideAccess: false,
    data: {
      email: validation.data.email,
      source: validation.data.source,
      isSubscribed: true,
    },
  })

  return apiOk(
    {
      subscribed: true,
      message: `Welcome to ${settings.storeName}. You are subscribed to studio releases and dispatches.`,
    },
    null,
    201,
  )
}
