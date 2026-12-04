import http from 'node:http'
import { spawn } from 'node:child_process'
import pg from 'pg'

const { Client } = pg
import { assertSafeTestDatabaseUri, buildIsolatedTestEnv } from './db-guard'
import { ensureTestPostgresRunning, pushTestSchema, stopTestPostgres } from './embedded-pg'
import { QA_RAZORPAY_TEST_KEYS } from '../fixtures/razorpay-payloads'

const APP_PORT = Number(process.env.PORT || 3100)
const CONTROL_PORT = Number(process.env.QA_CONTROL_PORT || 3101)

const createdRazorpayOrders = new Map<
  string,
  { id: string; amount: number; currency: string; receipt: string; notes: Record<string, string> }
>()
let razorpayPollItemsByOrder = new Map<
  string,
  Array<{ id: string; status: string; amount: number; currency: string; error_description?: string }>
>()

function runReconcileSubprocess(
  env: Record<string, string>,
  orderId: string,
  razorpayOrderId: string,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
      ['exec', 'tsx', 'tests/helpers/run-reconcile.ts', orderId, razorpayOrderId],
      {
        cwd: process.cwd(),
        env: {
          ...env,
          NEXT_RUNTIME: '',
          NODE_OPTIONS: '--conditions=react-server --no-deprecation',
        } as unknown as NodeJS.ProcessEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      },
    )
    let out = ''
    let errOut = ''
    child.stdout?.on('data', (d) => {
      out += d.toString()
    })
    child.stderr?.on('data', (d) => {
      errOut += d.toString()
    })
    child.on('exit', (code) => {
      if (code !== 0) {
        return reject(new Error(`reconcile subprocess failed (${code}): ${errOut}`))
      }
      const line = out.split(/\r?\n/).find((l) => l.startsWith('QA_RECONCILE_RESULT:'))
      if (!line) return reject(new Error(`Missing QA_RECONCILE_RESULT in output: ${out}`))
      resolve(JSON.parse(line.replace('QA_RECONCILE_RESULT:', '')) as Record<string, unknown>)
    })
    child.on('error', reject)
  })
}

function runResetSubprocess(env: Record<string, string>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
      ['exec', 'tsx', 'tests/helpers/run-reset.ts'],
      {
        cwd: process.cwd(),
        env: {
          ...env,
          NEXT_RUNTIME: '',
          NODE_OPTIONS: '--conditions=react-server --no-deprecation',
        } as unknown as NodeJS.ProcessEnv,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      },
    )
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`reset-test-db exited with code ${code}`))
    })
    child.on('error', reject)
  })
}

function coerceVariant(row: Record<string, unknown> | undefined) {
  if (!row) return null
  return {
    ...row,
    stock: Number(row.stock ?? 0),
    reserved_stock: Number(row.reserved_stock ?? 0),
  }
}

function coerceOrder(row: Record<string, unknown> | undefined) {
  if (!row) return null
  return {
    ...row,
    grand_total: Number(row.grand_total ?? 0),
  }
}

async function queryTestDbState(dbUri: string, query: URLSearchParams) {
  const safeUri = assertSafeTestDatabaseUri(dbUri)
  const client = new Client({ connectionString: safeUri })
  await client.connect()
  try {
    const sku = query.get('sku')
    const orderNumber = query.get('orderNumber')
    const slug = query.get('slug')
    const action = query.get('auditAction')

    const variantsRes = sku
      ? await client.query(
          `SELECT id, sku, stock, reserved_stock FROM product_variants WHERE sku = $1 LIMIT 1`,
          [sku],
        )
      : await client.query(
          `SELECT id, sku, stock, reserved_stock FROM product_variants ORDER BY sku ASC`,
        )

    const ordersRes = orderNumber
      ? await client.query(
          `SELECT id, order_number, status, payment_status, fulfillment_status, grand_total, coupon_code, shipment_tracking_number, shipment_carrier
           FROM orders WHERE order_number = $1 LIMIT 1`,
          [orderNumber],
        )
      : await client.query(
          `SELECT id, order_number, status, payment_status, fulfillment_status, grand_total, coupon_code
           FROM orders ORDER BY created_at DESC LIMIT 20`,
        )

    const paymentsRes = orderNumber
      ? await client.query(
          `SELECT p.id, p.provider, p.status, p.provider_payment_intent_id, p.gateway_order_id, p.gateway_payment_id, p.refunded_amount
           FROM payments p
           JOIN orders o ON o.id = p.order_id
           WHERE o.order_number = $1
           ORDER BY p.created_at DESC`,
          [orderNumber],
        )
      : { rows: [] }

    const reservationsRes = orderNumber
      ? await client.query(
          `SELECT r.id, r.status, r.quantity, r.variant_id
           FROM stock_reservations r
           JOIN orders o ON o.id = r.order_id
           WHERE o.order_number = $1`,
          [orderNumber],
        )
      : await client.query(
          `SELECT id, status, quantity, variant_id FROM stock_reservations WHERE status = 'active'`,
        )

    const auditRes = action
      ? await client.query(
          `SELECT id, action, entity_type, entity_id, summary, created_at
           FROM audit_logs WHERE action = $1 ORDER BY created_at DESC LIMIT 10`,
          [action],
        )
      : await client.query(
          `SELECT id, action, entity_type, entity_id, summary, created_at
           FROM audit_logs ORDER BY created_at DESC LIMIT 20`,
        )

    const prodRes = slug
      ? await client.query(
          `SELECT id, slug, title, total_stock, base_price FROM products WHERE slug = $1 LIMIT 1`,
          [slug],
        )
      : { rows: [] }

    return {
      variant: sku ? coerceVariant(variantsRes.rows[0]) : undefined,
      variants: variantsRes.rows.map((r) => coerceVariant(r)!),
      order: orderNumber ? coerceOrder(ordersRes.rows[0]) : undefined,
      orders: ordersRes.rows.map((r) => coerceOrder(r)!),
      payments: paymentsRes.rows.map((r) => ({
        ...r,
        refunded_amount: r.refunded_amount != null ? Number(r.refunded_amount) : null,
      })),
      reservations: reservationsRes.rows.map((r) => ({
        ...r,
        quantity: Number(r.quantity ?? 0),
      })),
      auditLogs: auditRes.rows,
      product: slug
        ? prodRes.rows[0]
          ? {
              ...prodRes.rows[0],
              total_stock: Number(prodRes.rows[0].total_stock ?? 0),
              base_price: Number(prodRes.rows[0].base_price ?? 0),
            }
          : null
        : undefined,
    }
  } finally {
    await client.end()
  }
}

function startControlAndGatewayServer(dbUri: string, testEnv: Record<string, string>) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1:${CONTROL_PORT}`)
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const rawBody = Buffer.concat(chunks).toString('utf8')

    const sendJson = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }

    try {
      // QA test control endpoints
      if (url.pathname === '/__qa/reset' && req.method === 'POST') {
        createdRazorpayOrders.clear()
        razorpayPollItemsByOrder.clear()
        await runResetSubprocess(testEnv)
        return sendJson(200, { ok: true })
      }

      if (url.pathname === '/__qa/state' && req.method === 'GET') {
        const state = await queryTestDbState(dbUri, url.searchParams)
        return sendJson(200, { ok: true, ...state })
      }

      if (url.pathname === '/__qa/razorpay-poll-seed' && req.method === 'POST') {
        const body = JSON.parse(rawBody || '{}') as {
          razorpayOrderId: string
          items: Array<{
            id: string
            status: string
            amount: number
            currency: string
            error_description?: string
          }>
        }
        razorpayPollItemsByOrder.set(body.razorpayOrderId, body.items || [])
        return sendJson(200, { ok: true })
      }

      if (url.pathname === '/__qa/reconcile-missed-webhook' && req.method === 'POST') {
        const body = JSON.parse(rawBody || '{}') as { orderId: string; razorpayOrderId: string }
        const result = await runReconcileSubprocess(testEnv, body.orderId, body.razorpayOrderId)
        return sendJson(200, { ok: true, ...result })
      }

      // Razorpay Test API Local Stub (only used when RAZORPAY_API_BASE_URL points here)
      if (url.pathname === '/v1/orders' && req.method === 'POST') {
        const expectedAuth = Buffer.from(
          `${QA_RAZORPAY_TEST_KEYS.keyId}:${QA_RAZORPAY_TEST_KEYS.keySecret}`,
        ).toString('base64')
        if (req.headers.authorization !== `Basic ${expectedAuth}`) {
          return sendJson(401, { error: { description: 'Unauthorized stub Razorpay credentials' } })
        }
        const body = JSON.parse(rawBody || '{}') as {
          amount: number
          currency: string
          receipt?: string
          notes?: Record<string, string>
        }
        const rzpOrderId = `order_qa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id: rzpOrderId,
          entity: 'order',
          amount: body.amount,
          currency: body.currency || 'INR',
          receipt: body.receipt || 'rcpt_qa',
          notes: body.notes || {},
          status: 'created',
        }
        createdRazorpayOrders.set(rzpOrderId, record)
        return sendJson(200, record)
      }

      const paymentsMatch = /^\/v1\/orders\/([^/]+)\/payments$/.exec(url.pathname)
      if (paymentsMatch && req.method === 'GET') {
        const rzpOrderId = decodeURIComponent(paymentsMatch[1])
        const items = razorpayPollItemsByOrder.get(rzpOrderId) ?? []
        return sendJson(200, { entity: 'collection', count: items.length, items })
      }

      const refundMatch = /^\/v1\/payments\/([^/]+)\/refund$/.exec(url.pathname)
      if (refundMatch && req.method === 'POST') {
        const body = JSON.parse(rawBody || '{}') as { amount?: number }
        return sendJson(200, {
          id: `rfnd_qa_${Date.now()}`,
          entity: 'refund',
          payment_id: decodeURIComponent(refundMatch[1]),
          amount: body.amount ?? 0,
          currency: 'INR',
          status: 'processed',
        })
      }

      return sendJson(404, { error: 'Not found' })
    } catch (err) {
      return sendJson(500, { error: err instanceof Error ? err.message : 'Internal stub error' })
    }
  })

  return new Promise<http.Server>((resolve) => {
    server.listen(CONTROL_PORT, '127.0.0.1', () => resolve(server))
  })
}

async function main() {
  const { uri } = await ensureTestPostgresRunning()
  console.log(`[e2e-server] Using isolated test PostgreSQL on port ${new URL(uri).port}`)

  pushTestSchema(uri)

  const testEnv = buildIsolatedTestEnv(uri, APP_PORT, {
    RAZORPAY_API_BASE_URL: `http://127.0.0.1:${CONTROL_PORT}`,
  })

  await runResetSubprocess(testEnv)
  console.log('[e2e-server] Test database seeded cleanly.')

  const controlServer = await startControlAndGatewayServer(uri, testEnv)
  console.log(`[e2e-server] QA control + Razorpay stub listening on http://127.0.0.1:${CONTROL_PORT}`)

  const nextChild = spawn(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['exec', 'next', 'dev', '--webpack', '--port', String(APP_PORT), '--hostname', '127.0.0.1'],
    {
      cwd: process.cwd(),
      env: testEnv as NodeJS.ProcessEnv,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    },
  )

  const cleanup = async () => {
    nextChild.kill('SIGTERM')
    controlServer.close()
    await stopTestPostgres().catch(() => null)
  }

  process.on('SIGINT', () => {
    void cleanup().finally(() => process.exit(0))
  })
  process.on('SIGTERM', () => {
    void cleanup().finally(() => process.exit(0))
  })

  nextChild.on('exit', async (code) => {
    controlServer.close()
    await stopTestPostgres().catch(() => null)
    process.exit(code ?? 0)
  })
}

main().catch(async (err) => {
  console.error('[e2e-server] Startup failed:', err)
  await stopTestPostgres().catch(() => null)
  process.exit(1)
})
