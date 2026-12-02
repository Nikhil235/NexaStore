import crypto from 'crypto'

const COD_OTP_TTL_MS = 10 * 60 * 1000

function getOtpSigningSecret(): string {
  const explicit = process.env.COD_OTP_SECRET?.trim() || process.env.PAYLOAD_SECRET?.trim()
  if (explicit) return explicit
  return 'nexastore-local-cod-otp-dev-secret'
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits.slice(-10)
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', getOtpSigningSecret())
    .update(payloadB64)
    .digest('base64url')
}

export function createCodOtpChallenge(params: {
  phone: string
  email?: string
  codeOverride?: string
}): { code: string; token: string; expiresAt: number } {
  const phone10 = normalizePhone(params.phone)
  const code = params.codeOverride ?? String(crypto.randomInt(100000, 999999))
  const expiresAt = Date.now() + COD_OTP_TTL_MS
  const digest = crypto
    .createHash('sha256')
    .update(`${phone10}:${code}`)
    .digest('hex')

  const payload = Buffer.from(
    JSON.stringify({
      p: phone10,
      e: (params.email ?? '').trim().toLowerCase(),
      h: digest,
      exp: expiresAt,
    }),
    'utf8',
  ).toString('base64url')

  const sig = signPayload(payload)
  return {
    code,
    token: `${payload}.${sig}`,
    expiresAt,
  }
}

export function verifyCodOtpChallenge(params: {
  phone: string
  code: string
  token: string
}): { valid: boolean; reason?: string } {
  const phone10 = normalizePhone(params.phone)
  const cleanCode = params.code.trim()
  const parts = params.token.trim().split('.')
  if (parts.length !== 2 || !cleanCode || !phone10) {
    return { valid: false, reason: 'Invalid COD OTP challenge format.' }
  }

  const [payloadB64, providedSig] = parts
  const expectedSig = signPayload(payloadB64)
  const a = Buffer.from(providedSig, 'utf8')
  const b = Buffer.from(expectedSig, 'utf8')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'COD OTP signature verification failed.' }
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      p?: string
      h?: string
      exp?: number
    }
    if (!parsed.exp || Date.now() > parsed.exp) {
      return { valid: false, reason: 'COD OTP has expired. Please request a new code.' }
    }
    if (parsed.p !== phone10) {
      return { valid: false, reason: 'Phone number does not match COD OTP.' }
    }
    const expectedDigest = crypto
      .createHash('sha256')
      .update(`${phone10}:${cleanCode}`)
      .digest('hex')
    const ha = Buffer.from(String(parsed.h ?? ''), 'utf8')
    const hb = Buffer.from(expectedDigest, 'utf8')
    if (ha.length !== hb.length || !crypto.timingSafeEqual(ha, hb)) {
      return { valid: false, reason: 'Incorrect 6-digit COD verification code.' }
    }
    return { valid: true }
  } catch {
    return { valid: false, reason: 'Unable to parse COD OTP token.' }
  }
}
