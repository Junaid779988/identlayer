/**
 * The SqlClient for a real database: postgres.js over a connection string.
 *
 * On Supabase use the connection string of the `postgres` role (Project
 * settings, Database). That role may switch to `service_role` and
 * `authenticated`, which is how the store runs every statement (see
 * ./postgres-store.ts). The string is a secret: it comes from the
 * environment (SUPABASE_DB_URL), never from the repository.
 *
 * Server only. Importing this module opens nothing; createPostgresClient does.
 */
import postgres from 'postgres'
import type { SqlClient } from './sql'

export interface PostgresClientOptions {
  /** Connections in the pool. Default 5. */
  max?: number
  /** Supabase's transaction pooler (port 6543) does not keep prepared statements. Default true. */
  prepare?: boolean
}

export function createPostgresClient(url: string, options: PostgresClientOptions = {}): SqlClient {
  const sql = postgres(url, { max: options.max ?? 5, prepare: options.prepare ?? true, onnotice: () => undefined })
  return {
    async transaction(fn) {
      return (await sql.begin(async (tx) =>
        fn({
          async query(text, params = []) {
            const rows = await tx.unsafe(text, [...params])
            return [...rows] as Array<Record<string, unknown>>
          },
        }),
      )) as Awaited<ReturnType<typeof fn>>
    },
    async close() {
      await sql.end({ timeout: 5 })
    },
  }
}
