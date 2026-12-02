import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { checkRateLimitAsync, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

const checkGiftSchema = z.object({
  code: z.string().trim().min(4, 'Enter a valid gift card code').max(40).toUpperCase(),
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = await checkRateLimitAsync(`gift-card-check:${ip}`, 15, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many gift card lookups. Please pause briefly.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = checkGiftSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Enter a valid gift card code.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'gift-cards',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { code: { equals: validation.data.code } },
  })
  const card = res.docs[0] as unknown as Record<string, unknown> | undefined

  if (!card || card.isActive === false) {
    return apiError('INVALID_GIFT_CARD', 'Gift card code not found or inactive.', 404)
  }
  if (card.expiresAt && new Date(String(card.expiresAt)).getTime() < Date.now()) {
    return apiError('EXPIRED_GIFT_CARD', 'This gift card has expired.', 422)
  }

  const currentBalance = Math.max(0, Number(card.currentBalance ?? 0))
  return apiOk({
    code: String(card.code),
    currentBalance,
    initialBalance: Number(card.initialBalance ?? currentBalance),
    expiresAt: card.expiresAt ? String(card.expiresAt) : null,
  })
}
