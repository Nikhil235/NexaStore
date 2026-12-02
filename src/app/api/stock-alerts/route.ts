import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { checkRateLimitAsync, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

const stockAlertSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  phone: z.string().trim().max(20).optional().default(''),
  productId: z.string().min(1),
  variantId: z.string().optional(),
  variantSku: z.string().trim().max(80).optional(),
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = await checkRateLimitAsync(`stock-alert:${ip}`, 10, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many back-in-stock requests. Please pause briefly.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = stockAlertSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please enter a valid email address.', 422, formatZodError(validation.error))
  }

  const data = validation.data
  const payload = await getPayloadClient()

  const existing = await payload.find({
    collection: 'stock-alerts',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: {
      and: [
        { email: { equals: data.email } },
        { product: { equals: data.productId } },
        ...(data.variantId ? [{ variant: { equals: data.variantId } }] : []),
        { status: { equals: 'pending' } },
      ],
    },
  })

  if (existing.docs[0]) {
    return apiOk({
      subscribed: true,
      alreadyRegistered: true,
      message: `We'll email ${data.email} the moment this edition is back in stock.`,
    })
  }

  await payload.create({
    collection: 'stock-alerts',
    overrideAccess: true,
    data: {
      email: data.email,
      phone: data.phone || undefined,
      product: data.productId,
      ...(data.variantId ? { variant: data.variantId } : {}),
      ...(data.variantSku ? { variantSku: data.variantSku } : {}),
      status: 'pending',
    },
  })

  return apiOk(
    {
      subscribed: true,
      alreadyRegistered: false,
      message: `Restock alert set! We'll notify ${data.email} as soon as inventory arrives.`,
    },
    null,
    201,
  )
}
