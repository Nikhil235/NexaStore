import crypto from 'crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function generateTotpSecret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength)
  let bits = 0
  let value = 0
  let output = ''

  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

function decodeBase32(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []

  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char)
    if (idx < 0) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function generateTotpToken(secret: string, timeMs = Date.now(), stepSeconds = 30): string {
  const key = decodeBase32(secret)
  const counter = Math.floor(timeMs / 1000 / stepSeconds)
  const msg = Buffer.alloc(8)
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  msg.writeUInt32BE(counter >>> 0, 4)

  const hmac = crypto.createHmac('sha1', key).update(msg).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  return String(code % 1_000_000).padStart(6, '0')
}

export function verifyTotpCode(secret: string, code: string, timeMs = Date.now()): boolean {
  const clean = code.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(clean) || !secret) return false

  for (const offsetSteps of [-1, 0, 1]) {
    const candidate = generateTotpToken(secret, timeMs + offsetSteps * 30_000)
    const a = Buffer.from(candidate, 'utf8')
    const b = Buffer.from(clean, 'utf8')
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true
    }
  }
  return false
}

export function buildOtpAuthUri(params: {
  email: string
  secret: string
  issuer?: string
}): string {
  const issuer = params.issuer ?? 'NexaStore Admin'
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(params.email)}?secret=${encodeURIComponent(params.secret)}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`
}
