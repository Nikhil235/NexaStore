import { getRawSqlClient } from '@/lib/commerce/sql-client'
import { getPayloadClient } from '@/lib/payload'
import { assertSafeTestDatabaseUri } from '../helpers/db-guard'
import { seedTestDatabase } from './seed-test-db'

const MUTABLE_TABLES = [
  'stock_reservations',
  'inventory_movements',
  'payments',
  'orders_items',
  'orders',
  'carts_items',
  'carts',
  'webhook_events',
  'audit_logs',
  'reviews',
  'contact_inquiries',
  'newsletter_subscribers',
  'product_questions',
  'stock_alerts',
]

export async function resetTransactionalTestData() {
  assertSafeTestDatabaseUri(process.env.DATABASE_URI)
  const payload = await getPayloadClient()
  const sql = getRawSqlClient(payload)

  if (sql && sql.dialect === 'postgres') {
    for (const table of MUTABLE_TABLES) {
      try {
        await sql.execute({ sql: `TRUNCATE TABLE "${table}" CASCADE` })
      } catch {
        // Ignore if table doesn't exist in minimal schema
      }
    }
  }

  return seedTestDatabase()
}
