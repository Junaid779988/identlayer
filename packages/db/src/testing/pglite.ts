/**
 * An in-process Postgres for tests: PGlite (Postgres 17 compiled to
 * WebAssembly) with pgcrypto and btree_gist. It applies supabase/tests/00_shim.sql (the roles,
 * `auth` schema and default grants a Supabase project provides) and then every
 * file in supabase/migrations in order, exactly as scripts/db-test.sh does on
 * a real server.
 *
 * One difference from the real harness: PGlite has a single superuser and it
 * is called `postgres`, so the migrations run as a superuser rather than as a
 * non-superuser with BYPASSRLS. Row-level security still applies to the
 * `authenticated` role the store switches to, which is what the tests check.
 *
 * The migrated database is built once per test file and cloned for each
 * test, so every test starts from an empty schema.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite, type PGliteInterface } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { withAmbientTransactions, type SqlClient, type SqlParam } from '../sql'

const here = path.dirname(fileURLToPath(import.meta.url))
export const SUPABASE_DIR = path.resolve(here, '../../../../supabase')

export function migrationFiles(dir: string = SUPABASE_DIR): string[] {
  const folder = path.join(dir, 'migrations')
  return fs
    .readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => path.join(folder, name))
}

async function build(): Promise<PGliteInterface> {
  const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  await db.exec(fs.readFileSync(path.join(SUPABASE_DIR, 'tests', '00_shim.sql'), 'utf8'))
  for (const file of migrationFiles()) {
    try {
      await db.exec(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      throw new Error(`Migration ${path.basename(file)} failed in PGlite: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return db
}

let template: Promise<PGliteInterface> | null = null

export interface TestDatabase {
  /** The store's client. Statements run in transactions under the role the store sets. */
  client: SqlClient
  /** Runs statements as the superuser, outside any role switch. For fixtures only. */
  superuser(text: string, params?: readonly SqlParam[]): Promise<Array<Record<string, unknown>>>
  close(): Promise<void>
}

export function pgliteClient(db: PGliteInterface): SqlClient {
  return withAmbientTransactions({
    async transaction(fn) {
      return db.transaction(async (tx) =>
        fn({
          async query(text, params = []) {
            return (await tx.query<Record<string, unknown>>(text, [...params])).rows
          },
        }),
      )
    },
    async close() {
      await db.close()
    },
  })
}

/** A fresh, migrated database. */
export async function createTestDatabase(): Promise<TestDatabase> {
  template ??= build()
  const db = await (await template).clone()
  return {
    client: pgliteClient(db),
    async superuser(text, params = []) {
      return (await db.query(text, [...params])).rows as Array<Record<string, unknown>>
    },
    close: () => db.close(),
  }
}
