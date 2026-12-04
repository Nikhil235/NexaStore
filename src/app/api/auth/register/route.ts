import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth, sanitizePublicUser } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { registerSchema } from '@/lib/validation/schemas'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { CART_SESSION_COOKIE, mergeGuestCartIntoUserCart } from '@/lib/commerce/cart'
import { runInBackground } from '@/lib/commerce/background'
import { dispatchVerificationEmail } from '@/lib/commerce/email-verification'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`auth:register:${ip}`, 10, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many registration attempts. Please try again shortly.', 429, undefined, {
      'Retry-After': String(rl.retryAfterSeconds),
    })
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = registerSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please check your registration details.', 422, formatZodError(validation.error))
  }

  const { name, email, phone, password } = validation.data
  const payload = await getPayloadClient()

  const existing = await payload.find({
    collection: 'users',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { email: { equals: email } },
  })
  if (existing.docs.length > 0) {
    return apiError('EMAIL_EXISTS', 'An account with this email already exists.', 409)
  }

  // Force role='customer' and status='active' server-side
  const createdUser = await payload.create({
    collection: 'users',
    overrideAccess: true,
    depth: 0,
    data: {
      name,
      email,
      phone: phone || undefined,
      password,
      role: 'customer',
      status: 'active',
      emailVerified: false,
    },
  })

  let requestOrigin = ''
  try {
    requestOrigin = new URL(request.url).origin
  } catch {
    requestOrigin = ''
  }

  await runInBackground(() =>
    dispatchVerificationEmail({
      userId: String(createdUser.id),
      email,
      requestOrigin,
    }),
  )

  const { user } = await appAuth.login(email, password)
  const guestCartSession = (await cookies()).get(CART_SESSION_COOKIE)?.value
  if (guestCartSession) {
    await mergeGuestCartIntoUserCart(user.id, guestCartSession)
  }

  return apiOk({ user: sanitizePublicUser(user) }, null, 201)
}
