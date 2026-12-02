import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { TotpAuthError, appAuth, sanitizePublicUser } from '@/lib/app-auth'
import { loginSchema } from '@/lib/validation/schemas'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { CART_SESSION_COOKIE, mergeGuestCartIntoUserCart } from '@/lib/commerce/cart'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rl = checkRateLimit(`auth:login:${ip}`, 15, 60_000)
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many login attempts. Please wait a minute.', 429, undefined, {
      'Retry-After': String(rl.retryAfterSeconds),
    })
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = loginSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please enter a valid email and password.', 422, formatZodError(validation.error))
  }

  try {
    const { user } = await appAuth.login(
      validation.data.email,
      validation.data.password,
      validation.data.totpCode || undefined,
    )
    const guestCartSession = (await cookies()).get(CART_SESSION_COOKIE)?.value
    if (guestCartSession) {
      await mergeGuestCartIntoUserCart(user.id, guestCartSession)
    }
    return apiOk({ user: sanitizePublicUser(user) })
  } catch (err) {
    if (err instanceof TotpAuthError) {
      return apiError(err.code, err.message, 401)
    }
    const message =
      err instanceof Error && err.message.includes('suspended')
        ? err.message
        : 'Invalid email or password.'
    return apiError('INVALID_CREDENTIALS', message, 401)
  }
}
