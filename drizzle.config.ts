import 'dotenv/config'
import dotenv from 'dotenv'
import { defineConfig } from 'drizzle-kit'
import path from 'path'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const pgUri =
  [
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URI,
    process.env.POSTGRES_URL,
    process.env.DATABASE_URL,
  ]
    .map((v) => v?.trim() || '')
    .find((v) => /^postgres(ql)?:\/\//i.test(v)) || ''

export default defineConfig({
  dialect: 'postgresql',
  dbCredentials: {
    url: pgUri,
  },
})
