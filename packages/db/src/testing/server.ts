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
import fs from 'node:fs'
import path from 'node:path'
import postgres from 'postgres'
import { createPostgresClient } from '../driver'
import { migrationFiles, SUPABASE_DIR, type TestDatabase } from './pglite'

const TEMPLATE = 'identlayer_store_template'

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
    await admin.unsafe(`drop database if exists ${TEMPLATE} with (force)`)
    await admin.unsafe(`create database ${TEMPLATE}`)
  } finally {
    await admin.end()
  }
  const db = postgres(withDatabase(adminUrl, TEMPLATE), { max: 1, onnotice: () => undefined })
  try {
    await db.unsafe(fs.readFileSync(path.join(SUPABASE_DIR, 'tests', '00_shim.sql'), 'utf8'))
    for (const file of migrationFiles()) {
      await db.unsafe(`set role postgres;\n${fs.readFileSync(file, 'utf8')}\n;reset role;`)
    }
  } finally {
    await db.end()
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
