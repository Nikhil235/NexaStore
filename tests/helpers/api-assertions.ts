import { expect } from 'vitest'

const SENSITIVE_FIELD_NAMES = new Set([
  'costPrice',
  'password',
  'hash',
  'salt',
  'totpSecret',
  'resetPasswordToken',
  'resetPasswordExpiration',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'PAYLOAD_SECRET',
  'SUPABASE_SERVICE_ROLE_KEY',
])

const SECRET_VALUE_SUBSTRINGS = [
  'rzp_test_secret_',
  'whsec_test_',
  'qa-test-only-payload-secret',
  'MkJWVBpO82mmMfEG',
]

export async function expectApiEnvelope(
  response: Response,
  expectedStatus: number,
  expectedSuccess: boolean,
  options: { allowCostPrice?: boolean } = {},
) {
  expect(response.status).toBe(expectedStatus)
  const json = (await response.json()) as {
    success: boolean
    data: unknown
    error: { code: string; message: string; details?: Record<string, string[]> } | null
    meta: Record<string, unknown> | null
  }
  expect(typeof json.success).toBe('boolean')
  expect(json.success).toBe(expectedSuccess)
  expect('data' in json).toBe(true)
  expect('error' in json).toBe(true)
  expect('meta' in json).toBe(true)
  if (expectedSuccess) {
    expect(json.error).toBeNull()
  } else {
    expect(json.data).toBeNull()
    expect(json.error).toBeTruthy()
    expect(typeof json.error?.code).toBe('string')
    expect(typeof json.error?.message).toBe('string')
  }
  assertNoSensitiveFields(json, 'root', options)
  return json
}

export function assertNoSensitiveFields(
  payload: unknown,
  trail = 'root',
  options: { allowCostPrice?: boolean } = {},
): void {
  if (payload === null || payload === undefined) return
  if (typeof payload === 'string') {
    for (const marker of SECRET_VALUE_SUBSTRINGS) {
      if (payload.includes(marker)) {
        throw new Error(`Sensitive secret marker "${marker}" leaked at ${trail}`)
      }
    }
    return
  }
  if (Array.isArray(payload)) {
    payload.forEach((item, index) => assertNoSensitiveFields(item, `${trail}[${index}]`, options))
    return
  }
  if (typeof payload === 'object') {
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
      const inValidationDetails = trail.startsWith('root.error.details')
      const allowedCostPrice = Boolean(options.allowCostPrice && key === 'costPrice')
      if (!inValidationDetails && !allowedCostPrice && SENSITIVE_FIELD_NAMES.has(key)) {
        throw new Error(`Sensitive field "${key}" exposed at ${trail}.${key}`)
      }
      assertNoSensitiveFields(value, `${trail}.${key}`, options)
    }
  }
}
