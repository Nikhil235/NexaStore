import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })
process.env.PAYLOAD_DB_PUSH = 'true'

async function main() {
  const dbUri =
    [
      process.env.POSTGRES_URL_NON_POOLING,
      process.env.DATABASE_URI,
      process.env.POSTGRES_URL,
      process.env.DATABASE_URL,
    ]
      .map((v) => v?.trim() || '')
      .find((v) => /^postgres(ql)?:\/\//i.test(v)) || ''
  if (!/^postgres(ql)?:\/\//i.test(dbUri)) {
    console.error(
      '[db:push] ERROR: DATABASE_URI must be a PostgreSQL connection string (postgresql://... or postgres://...).',
    )
    console.error(
      '[db:push] Update .env.local or Vercel environment variables before running pnpm db:push.',
    )
    process.exit(1)
  }

  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('@payload-config'),
  ])

  const payloadConfig = await config
  const payload = await getPayload({ config: payloadConfig })
  console.log('[db:push] PostgreSQL schema synchronized successfully.')
  if (typeof payload.db?.destroy === 'function') {
    await payload.db.destroy()
  }
  process.exit(0)
}

main().catch((err) => {
  console.error('[db:push] Failed:', err)
  process.exit(1)
})
