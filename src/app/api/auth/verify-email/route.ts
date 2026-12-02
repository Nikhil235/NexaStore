import { NextRequest } from 'next/server'
import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import {
  dispatchVerificationEmail,
  verifyEmailVerificationToken,
} from '@/lib/commerce/email-verification'
import { checkRateLimit, getClientIp } from '@/lib/commerce/rate-limit'
import { getPayloadClient } from '@/lib/payload'

async function verifyTokenAndActivate(token: string) {
  const check = verifyEmailVerificationToken(token)
  if (!check.valid) {
    return apiError('INVALID_TOKEN', check.reason, 400)
  }

  const payload = await getPayloadClient()
  let userDoc: Record<string, unknown>
  try {
    userDoc = (await payload.findByID({
      collection: 'users',
      id: check.userId,
      overrideAccess: true,
      depth: 0,
    })) as unknown as Record<string, unknown>
  } catch {
    return apiError('NOT_FOUND', 'Matching account not found.', 404)
  }

  if (String(userDoc.email ?? '').trim().toLowerCase() !== check.email) {
    return apiError('INVALID_TOKEN', 'Verification token does not match this account.', 400)
  }

  if (!userDoc.emailVerified) {
    await payload.update({
      collection: 'users',
      id: check.userId,
      overrideAccess: true,
      data: { emailVerified: true },
    })
  }

  return apiOk({ verified: true, email: check.email })
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token') || ''
  if (!token.trim()) {
    return apiError('MISSING_TOKEN', 'Verification token is required.', 400)
  }
  return verifyTokenAndActivate(token)
}

export async function POST(request: Request) {
  const rawText = await request.clone().text().catch(() => '')
  if (rawText.trim()) {
    const parsedBody = await parseJsonBody<{ token?: string }>(request)
    if (parsedBody.ok && typeof parsedBody.body?.token === 'string' && parsedBody.body.token.trim()) {
      return verifyTokenAndActivate(parsedBody.body.token)
    }
  }

  const ip = getClientIp(request)
  const rl = checkRateLimit(`auth:verify-send:${ip}`, 5, 60_000)
  if (!rl.allowed) {
    return apiError(
      'RATE_LIMITED',
      'Please wait before requesting another verification email.',
      429,
      undefined,
      { 'Retry-After': String(rl.retryAfterSeconds) },
    )
  }

  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Sign in to request a verification email.', 401)
  }

  if (user.emailVerified) {
    return apiOk({ alreadyVerified: true, sent: false })
  }

  let requestOrigin = ''
  try {
    requestOrigin = new URL(request.url).origin
  } catch {
    requestOrigin = ''
  }

  await dispatchVerificationEmail({
    userId: user.id,
    email: user.email,
    requestOrigin,
  })

  return apiOk({ sent: true, email: user.email })
}
