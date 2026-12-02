import { z } from 'zod'
import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from '@/lib/commerce/totp'
import { getPayloadClient } from '@/lib/payload'

const verifySchema = z.object({
  secret: z.string().trim().min(16).max(64),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit authenticator code'),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'dashboard:view')) {
    return apiError('FORBIDDEN', 'Staff permissions required.', 403)
  }

  const payload = await getPayloadClient()
  const doc = (await payload.findByID({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const enabled = Boolean(doc.totpEnabled)
  if (enabled) {
    return apiOk({ enabled: true })
  }

  const secret =
    typeof doc.totpSecret === 'string' && doc.totpSecret.length >= 16
      ? doc.totpSecret
      : generateTotpSecret()

  if (!doc.totpSecret) {
    await payload.update({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
      data: { totpSecret: secret },
    })
  }

  return apiOk({
    enabled: false,
    secret,
    otpauthUri: buildOtpAuthUri({ email: user.email, secret }),
  })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'dashboard:view')) {
    return apiError('FORBIDDEN', 'Staff permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = verifySchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Enter a valid 6-digit TOTP code.', 422)
  }

  const ok = verifyTotpCode(validation.data.secret, validation.data.code)
  if (!ok) {
    return apiError('INVALID_TOTP', 'Authenticator code did not match. Ensure device time is synced.', 422)
  }

  const payload = await getPayloadClient()
  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: {
      totpSecret: validation.data.secret,
      totpEnabled: true,
    },
  })

  return apiOk({ enabled: true, message: 'Two-factor authentication (TOTP) enabled for your staff account.' })
}

export async function DELETE() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'dashboard:view')) {
    return apiError('FORBIDDEN', 'Staff permissions required.', 403)
  }

  const payload = await getPayloadClient()
  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: { totpEnabled: false, totpSecret: '' },
  })

  return apiOk({ enabled: false, message: 'Two-factor authentication disabled.' })
}
