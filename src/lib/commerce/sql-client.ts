export interface RawSqlResult {
  rows?: Array<Record<string, unknown>>
  rowsAffected?: number
}

export interface RawSqlClient {
  dialect: 'postgres' | 'sqlite'
  execute: (stmt: { sql: string; args?: unknown[] }) => Promise<RawSqlResult>
}

interface PgPoolLike {
  query: (
    text: string,
    params?: unknown[],
  ) => Promise<{ rows?: Array<Record<string, unknown>>; rowCount?: number | null }>
}

interface LibSqlClientLike {
  execute: (stmt: { sql: string; args?: unknown[] }) => Promise<RawSqlResult>
}

/**
 * Converts positional `?` placeholders outside single-quoted SQL string literals
 * to PostgreSQL `$1, $2, ...` parameters.
 */
export function convertPositionalParamsToPg(sql: string): string {
  let index = 0
  let inSingleQuote = false
  let out = ''

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i]
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''"
        i += 1
        continue
      }
      inSingleQuote = !inSingleQuote
      out += ch
      continue
    }

    if (ch === '?' && !inSingleQuote) {
      index += 1
      out += `$${index}`
      continue
    }

    out += ch
  }

  return out
}

export function getRawSqlClient(payload: unknown): RawSqlClient | null {
  const db = (
    payload as {
      db?: {
        pool?: PgPoolLike
        client?: LibSqlClientLike
      }
    } | null | undefined
  )?.db

  if (db?.pool && typeof db.pool.query === 'function') {
    const pool = db.pool
    return {
      dialect: 'postgres',
      async execute({ sql, args }) {
        const pgSql = convertPositionalParamsToPg(sql)
        const result = await pool.query(pgSql, args ?? [])
        return {
          rows: result.rows ?? [],
          rowsAffected: result.rowCount ?? 0,
        }
      },
    }
  }

  if (db?.client && typeof db.client.execute === 'function') {
    const client = db.client
    return {
      dialect: 'sqlite',
      execute: (stmt) => client.execute(stmt),
    }
  }

  return null
}
