import { apiError, apiOk } from '@/lib/api-response'
import { checkRateLimitAsync, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const ip = getClientIp(request)
  const rl = await checkRateLimitAsync(`review-helpful:${ip}:${id}`, 2, 3_600_000)
  if (!rl.allowed) {
    return apiError('ALREADY_VOTED', 'You have already marked this review helpful.', 429)
  }

  const payload = await getPayloadClient()
  try {
    const existing = (await payload.findByID({
      collection: 'reviews',
      id,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>

    if (existing.status !== 'approved') {
      return apiError('NOT_FOUND', 'Approved review not found.', 404)
    }

    const nextHelpful = Number(existing.helpfulCount ?? 0) + 1
    await payload.update({
      collection: 'reviews',
      id,
      overrideAccess: true,
      data: { helpfulCount: nextHelpful },
      context: { skipProductSync: true },
    })

    return apiOk({ helpfulCount: nextHelpful })
  } catch {
    return apiError('NOT_FOUND', 'Review not found.', 404)
  }
}
