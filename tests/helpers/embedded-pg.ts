import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { spawnSync } from 'node:child_process'
import EmbeddedPostgres from 'embedded-postgres'
import { assertSafeTestDatabaseUri, buildIsolatedTestEnv } from './db-guard'

export const DEFAULT_TEST_PG_PORT = Number(process.env.TEST_PG_PORT || 54329)
export const DEFAULT_TEST_PG_DB = 'nexastore_test'
export const DEFAULT_TEST_PG_USER = 'postgres'
export const DEFAULT_TEST_PG_PASS = 'postgres'
export const DEFAULT_TEST_PG_DIR = path.resolve(process.cwd(), '.tmp', 'pg-test-data')
export const DEFAULT_TEST_DATABASE_URI = `postgresql://${DEFAULT_TEST_PG_USER}:${DEFAULT_TEST_PG_PASS}@127.0.0.1:${DEFAULT_TEST_PG_PORT}/${DEFAULT_TEST_PG_DB}`

let embeddedInstance: EmbeddedPostgres | null = null

function isPortOpen(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket()
    socket.setTimeout(600)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('error', () => {
      socket.destroy()
      resolve(false)
    })
    socket.connect(port, host)
  })
}

export async function ensureTestPostgresRunning(): Promise<{
  uri: string
  startedEmbedded: boolean
}> {
  const overrideUri = process.env.TEST_DATABASE_URI?.trim()
  if (overrideUri) {
    return { uri: assertSafeTestDatabaseUri(overrideUri), startedEmbedded: false }
  }

  const uri = assertSafeTestDatabaseUri(DEFAULT_TEST_DATABASE_URI)

  if (await isPortOpen(DEFAULT_TEST_PG_PORT)) {
    return { uri, startedEmbedded: false }
  }

  fs.mkdirSync(path.dirname(DEFAULT_TEST_PG_DIR), { recursive: true })
  const alreadyInitialised = fs.existsSync(path.join(DEFAULT_TEST_PG_DIR, 'PG_VERSION'))

  // Clean stale postmaster.pid left behind if an earlier run crashed
  const stalePidFile = path.join(DEFAULT_TEST_PG_DIR, 'postmaster.pid')
  if (fs.existsSync(stalePidFile)) {
    try {
      fs.unlinkSync(stalePidFile)
    } catch {
      // Ignore if still locked
    }
  }

  const pg = new EmbeddedPostgres({
    databaseDir: DEFAULT_TEST_PG_DIR,
    user: DEFAULT_TEST_PG_USER,
    password: DEFAULT_TEST_PG_PASS,
    port: DEFAULT_TEST_PG_PORT,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {
      // Suppress noisy pg logs unless debugging
    },
  })

  if (!alreadyInitialised) {
    await pg.initialise()
  }
  await pg.start()
  embeddedInstance = pg

  const client = pg.getPgClient('postgres')
  await client.connect()
  try {
    const res = await client.query(
      `SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = $1`,
      [DEFAULT_TEST_PG_DB],
    )
    if (res.rowCount === 0) {
      await client.query(
        `CREATE DATABASE ${DEFAULT_TEST_PG_DB} WITH ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C' TEMPLATE=template0`,
      )
    } else if (String(res.rows[0]?.enc ?? '').toUpperCase() !== 'UTF8') {
      await client.query(`DROP DATABASE ${DEFAULT_TEST_PG_DB}`)
      await client.query(
        `CREATE DATABASE ${DEFAULT_TEST_PG_DB} WITH ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C' TEMPLATE=template0`,
      )
    }
  } finally {
    await client.end()
  }

  return { uri, startedEmbedded: true }
}

export async function stopTestPostgres(): Promise<void> {
  if (embeddedInstance) {
    const inst = embeddedInstance
    embeddedInstance = null
    await Promise.race([
      inst.stop().catch(() => null),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ])
  }
  const pidFile = path.join(DEFAULT_TEST_PG_DIR, 'postmaster.pid')
  if (fs.existsSync(pidFile)) {
    try {
      const pidLine = fs.readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]?.trim()
      const pid = Number(pidLine)
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 'SIGTERM')
        } catch {
          // Process already exited
        }
      }
    } catch {
      // Ignore PID cleanup errors
    }
  }
}

export function pushTestSchema(uri: string): void {
  const safeUri = assertSafeTestDatabaseUri(uri)
  const env = buildIsolatedTestEnv(safeUri, 3100, {
    PAYLOAD_DB_PUSH: 'true',
    NODE_OPTIONS: '--no-deprecation',
  })

  const res = spawnSync(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['exec', 'tsx', 'scripts/db-push.ts'],
    {
      cwd: process.cwd(),
      env: env as NodeJS.ProcessEnv,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    },
  )

  if (res.status !== 0) {
    throw new Error(`[embedded-pg] Test schema push failed with exit code ${res.status ?? 'null'}`)
  }
}
