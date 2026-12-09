/**
 * The same test database as ./pglite.ts, on a real Postgres server, for when
 * IDENTLAYER_TEST_DATABASE_URL names one (a superuser connection to a
 * throwaway server, such as the one scripts/db-test.sh starts with
 * DB_TEST_KEEP=1). Never point it at a Supabase project: it creates and drops
 * databases.
 *
 * A template database gets the shim as the superuser and every migration as
 * the non-superuser `postgres` role, as on Supabase. Each test gets its own
 * database copied from the template.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import postgres from 'postgres'
import { createPostgresClient } from '../driver'
import { migrationFiles, SUPABASE_DIR, type TestDatabase } from './pglite'

/**
 * Test files run in parallel workers, each in its own process. They share one
 * template per set of migrations: its name carries a hash of the shim and the
 * migrations, and it is built under an advisory lock, so two workers never
 * drop and rebuild it under each other, and a changed migration gets a new one.
 */
function templateName(): string {
  const hash = createHash('sha256')
  for (const file of [path.join(SUPABASE_DIR, 'tests', '00_shim.sql'), ...migrationFiles()]) hash.update(fs.readFileSync(file))
  return `identlayer_store_template_${hash.digest('hex').slice(0, 16)}`
}
const TEMPLATE = templateName()
const LOCK = 7_204_119

function withDatabase(url: string, database: string): string {
  const parsed = new URL(url)
  parsed.pathname = `/${database}`
  return parsed.toString()
}

let template: Promise<void> | null = null
let counter = 0

async function buildTemplate(adminUrl: string): Promise<void> {
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined })
  try {
    await admin.unsafe(`select pg_advisory_lock(${LOCK})`)
    const [found] = await admin.unsafe(`select 1 from pg_database where datname = '${TEMPLATE}' and datistemplate`)
    if (found !== undefined) return
    await admin.unsafe(`drop database if exists ${TEMPLATE} with (force)`)
    await admin.unsafe(`create database ${TEMPLATE}`)
    const db = postgres(withDatabase(adminUrl, TEMPLATE), { max: 1, onnotice: () => undefined })
    try {
      await db.unsafe(fs.readFileSync(path.join(SUPABASE_DIR, 'tests', '00_shim.sql'), 'utf8'))
      for (const file of migrationFiles()) {
        await db.unsafe(`set role postgres;\n${fs.readFileSync(file, 'utf8')}\n;reset role;`)
      }
    } finally {
      await db.end()
    }
    /* Marked only once it is complete, so a half built one is never copied. */
    await admin.unsafe(`alter database ${TEMPLATE} is_template true`)
  } finally {
    await admin.unsafe(`select pg_advisory_unlock(${LOCK})`).catch(() => undefined)
    await admin.end()
  }
}

export async function createServerTestDatabase(adminUrl: string): Promise<TestDatabase> {
  template ??= buildTemplate(adminUrl)
  await template
  counter += 1
  const name = `identlayer_store_${process.pid}_${counter}`
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined })
  await admin.unsafe(`create database ${name} template ${TEMPLATE}`)
  const url = withDatabase(adminUrl, name)
  const client = createPostgresClient(url, { max: 2 })
  const raw = postgres(url, { max: 1, onnotice: () => undefined })
  return {
    client,
    async superuser(text, params = []) {
      return [...(await raw.unsafe(text, [...params]))] as Array<Record<string, unknown>>
    },
    async close() {
      await client.close()
      await raw.end()
      await admin.unsafe(`drop database if exists ${name} with (force)`)
      await admin.end()
    },
  }
}

/**
 * A migrated, empty database called `name` on a throwaway server, for an end
 * to end run (apps/compliance/scripts/store-e2e-setup.ts). Replaces any
 * database of that name. Never point it at a Supabase project.
 */
export async function createMigratedDatabase(adminUrl: string, name: string): Promise<string> {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(name)) throw new Error('A database name is lower case letters, digits and underscores')
  template ??= buildTemplate(adminUrl)
  await template
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined })
  try {
    await admin.unsafe(`drop database if exists ${name} with (force)`)
    await admin.unsafe(`create database ${name} template ${TEMPLATE}`)
  } finally {
    await admin.end()
  }
  return withDatabase(adminUrl, name)
}
