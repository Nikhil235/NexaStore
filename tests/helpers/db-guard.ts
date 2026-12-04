/**
 * Hard safety guard ensuring automated tests NEVER touch the dev/prod Supabase
 * or Neon databases.
 */
const FORBIDDEN_HOST_PATTERNS = [
  /supabase\.co/i,
  /pooler\.supabase\.com/i,
  /luvmymgzgujygpoduowu/i,
  /neon\.tech/i,
]

export function assertSafeTestDatabaseUri(uri: string | undefined): string {
  const trimmed = (uri ?? '').trim()
  if (!trimmed || !/^postgres(ql)?:\/\//i.test(trimmed)) {
    throw new Error(
      `[db-guard] Refusing to run tests without an isolated PostgreSQL connection string. Got "${trimmed}".`,
    )
  }

  let hostname = ''
  let dbName = ''
  try {
    const parsed = new URL(trimmed)
    hostname = parsed.hostname.toLowerCase()
    dbName = parsed.pathname.replace(/^\/+/, '').toLowerCase()
  } catch {
    throw new Error(`[db-guard] Invalid PostgreSQL test URI: "${trimmed}".`)
  }

  const isLocal = hostname === '127.0.0.1' || hostname === 'localhost'
  const matchesForbidden = FORBIDDEN_HOST_PATTERNS.some((re) => re.test(trimmed))

  if (matchesForbidden && process.env.ALLOW_REMOTE_TEST_DB !== 'true') {
    throw new Error(
      `[db-guard] BLOCKED: Refusing to execute test suite against remote/production host "${hostname}".`,
    )
  }

  if (!isLocal && !dbName.includes('test') && process.env.ALLOW_REMOTE_TEST_DB !== 'true') {
    throw new Error(
      `[db-guard] BLOCKED: Non-local test database "${hostname}/${dbName}" must include "test" in database name.`,
    )
  }

  return trimmed
}

export function buildIsolatedTestEnv(
  dbUri: string,
  port = 3100,
  extraEnv: Record<string, string> = {},
): Record<string, string> {
  const safeUri = assertSafeTestDatabaseUri(dbUri)
  const baseUrl = `http://127.0.0.1:${port}`

  return {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(port),
    DATABASE_URI: safeUri,
    POSTGRES_URL: safeUri,
    POSTGRES_URL_NON_POOLING: safeUri,
    DATABASE_URL: safeUri,
    PAYLOAD_SECRET: 'qa-test-only-payload-secret-do-not-use-in-prod-9f8e7d6c5b',
    NEXT_PUBLIC_SITE_URL: baseUrl,
    DEMO_PAYMENTS: 'true',
    ALLOW_LOCAL_DEMO_PAYMENTS: 'true',
    ALLOW_SEARCH_INDEXING: 'false',
    QA_E2E_ISOLATED: 'true',
    QA_DEFAULT_PROVIDER: 'demo_gateway',
    // Strip external integration credentials so test runs remain completely local and sandboxed
    RESEND_API_KEY: '',
    UPSTASH_REDIS_REST_URL: '',
    UPSTASH_REDIS_REST_TOKEN: '',
    BLOB_READ_WRITE_TOKEN: '',
    CLOUDINARY_CLOUD_NAME: '',
    CLOUDINARY_API_KEY: '',
    CLOUDINARY_API_SECRET: '',
    SHIPPING_WEBHOOK_SECRET: 'whsec_shipping_test_nexastore_qa',
    RAZORPAY_KEY_ID: 'rzp_test_nexastore_qa',
    RAZORPAY_KEY_SECRET: 'rzp_test_secret_nexastore_qa',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_test_nexastore_qa',
    NEXT_PUBLIC_RAZORPAY_KEY_ID: 'rzp_test_nexastore_qa',
    CRON_SECRET: 'cron_secret_test_nexastore_qa',
    PG_POOL_MAX: '5',
    ...extraEnv,
  }
}
