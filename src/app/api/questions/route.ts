import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { checkRateLimitAsync, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

const createQuestionSchema = z.object({
  productId: z.string().min(1),
  authorName: z.string().trim().min(2, 'Name is required').max(80),
  authorEmail: z.string().trim().email('Valid email optional').toLowerCase().optional().or(z.literal('')),
  question: z.string().trim().min(8, 'Question must be at least 8 characters').max(500),
})

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const productId = searchParams.get('productId')
  if (!productId) {
    return apiError('MISSING_PRODUCT', 'productId query parameter is required.', 400)
  }

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'product-questions',
    overrideAccess: false,
    depth: 0,
    limit: 50,
    sort: '-createdAt',
    where: {
      and: [
        { product: { equals: productId } },
        { status: { equals: 'published' } },
      ],
    },
  })

  const questions = (res.docs as unknown as Array<Record<string, unknown>>).map((q) => ({
    id: String(q.id),
    authorName: String(q.authorName ?? 'Customer'),
    question: String(q.question ?? ''),
    answer: q.answer ? String(q.answer) : '',
    answeredBy: q.answeredBy ? String(q.answeredBy) : 'NexaStore Product Specialist',
    answeredAt: q.answeredAt ? String(q.answeredAt) : null,
    createdAt: String(q.createdAt ?? ''),
  }))

  return apiOk({ questions })
}

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = await checkRateLimitAsync(`question:${ip}`, 6, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many questions submitted. Please pause briefly.', 429)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = createQuestionSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please check your question details.', 422, formatZodError(validation.error))
  }

  const user = await appAuth.getCurrentUser()
  const payload = await getPayloadClient()
  const data = validation.data

  await payload.create({
    collection: 'product-questions',
    overrideAccess: true,
    data: {
      product: data.productId,
      ...(user ? { user: user.id } : {}),
      authorName: user?.name || data.authorName,
      authorEmail: user?.email || data.authorEmail || undefined,
      question: data.question,
      status: 'pending',
    },
  })

  return apiOk(
    {
      message: 'Thanks! Your question has been sent to our Bengaluru product team and will appear once answered.',
    },
    null,
    201,
  )
}
