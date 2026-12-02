import 'server-only'
import crypto from 'crypto'
import { buildEmailStoreContext, sendTransactionalEmail } from './email'
import { renderEmailVerificationEmail } from './email-templates'

interface VerificationTokenPayload {
  uid: string
  email: string
  exp: number
}

function getVerificationSecret(): string {
  const secret = process.env.PAYLOAD_SECRET?.trim()
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PAYLOAD_SECRET is required for email verification tokens in production.')
  }
  return 'local-dev-payload-secret-set-env-local'
}

export function createEmailVerificationToken(params: {
  userId: string
  email: string
  ttlHours?: number
}): string {
  const ttlHours = params.ttlHours ?? 24
  const payload: VerificationTokenPayload = {
    uid: String(params.userId),
    email: params.email.trim().toLowerCase(),
    exp: Date.now() + ttlHours * 60 * 60 * 1000,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = crypto
    .createHmac('sha256', getVerificationSecret())
    .update(encoded)
    .digest('hex')
  return `${encoded}.${sig}`
}

export function verifyEmailVerificationToken(
  token: string,
): { valid: true; userId: string; email: string } | { valid: false; reason: string } {
  const trimmed = token.trim()
  const parts = trimmed.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'Malformed verification token.' }
  }

  const [encoded, providedSig] = parts
  const expectedSig = crypto
    .createHmac('sha256', getVerificationSecret())
    .update(encoded)
    .digest('hex')

  const providedBuf = Buffer.from(providedSig, 'utf8')
  const expectedBuf = Buffer.from(expectedSig, 'utf8')
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid verification signature.' }
  }

  let parsed: VerificationTokenPayload
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as VerificationTokenPayload
  } catch {
    return { valid: false, reason: 'Corrupt verification payload.' }
  }

  if (!parsed?.uid || !parsed?.email || typeof parsed.exp !== 'number') {
    return { valid: false, reason: 'Incomplete verification payload.' }
  }
  if (parsed.exp <= Date.now()) {
    return { valid: false, reason: 'Verification link has expired. Request a fresh link from your account.' }
  }

  return {
    valid: true,
    userId: String(parsed.uid),
    email: String(parsed.email).trim().toLowerCase(),
  }
}

export async function dispatchVerificationEmail(params: {
  userId: string
  email: string
  requestOrigin?: string
}) {
  const storeCtx = await buildEmailStoreContext(params.requestOrigin)
  const base = (storeCtx.siteUrl || params.requestOrigin || 'http://localhost:3000').replace(
    /\/$/,
    '',
  )
  const token = createEmailVerificationToken({
    userId: params.userId,
    email: params.email,
    ttlHours: 24,
  })
  const verifyUrl = `${base}/verify-email?token=${encodeURIComponent(token)}`
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex').slice(0, 16)
  const rendered = renderEmailVerificationEmail({
    verifyUrl,
    expiresInHours: 24,
    store: storeCtx,
  })

  return sendTransactionalEmail({
    to: params.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    idempotencyKey: `verify-email:${tokenHash}`,
    eventType: 'email_verification',
  })
}
