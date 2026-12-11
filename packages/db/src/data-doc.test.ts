/**
 * docs/DATA.md against supabase/migrations (address pass, 11 December 2026).
 *
 *  - Every table a migration's text creates is named in DATA.md, in
 *    backticks, as `schema.table` or, for the public schema, `table`.
 *  - "Every table and its fields" lists each table the migrated database's
 *    catalog holds (PGlite, or a real server with IDENTLAYER_TEST_DATABASE_URL)
 *    with exactly its fields in order, and nothing else, so a new table or a
 *    new field fails here until DATA.md says it is stored.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, migrationFiles, SUPABASE_DIR, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const DOC = path.resolve(SUPABASE_DIR, '..', 'docs', 'DATA.md')
const doc = fs.readFileSync(DOC, 'utf8')

/** Tables a migration's text creates. Comments are dropped first (as schema-proposal.test.ts reads them). */
function createdTables(files: readonly string[]): string[] {
  const found = new Set<string>()
  for (const file of files) {
    const sql = fs
      .readFileSync(file, 'utf8')
      .replace(/--[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
    for (const match of sql.matchAll(/\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?("?[a-z_]+"?)\s*\.\s*("?[a-z_]+"?)/gi)) {
      found.add(`${match[1]!.replace(/"/g, '')}.${match[2]!.replace(/"/g, '')}`.toLowerCase())
    }
  }
  return [...found].sort()
}

/** Whether DATA.md names a table in backticks: `schema.table`, or `table` alone for the public schema. */
function named(markdown: string, table: string): boolean {
  const [schema, name] = table.split('.') as [string, string]
  if (markdown.includes(`\`${table}\``)) return true
  return schema === 'public' && new RegExp(`\`${name}(\\.[a-z_]+)?\``).test(markdown)
}

/** The rows under "## Every table and its fields": table to its fields in order. */
function listedFields(markdown: string): Map<string, string[]> {
  const start = markdown.indexOf('\n## Every table and its fields')
  if (start < 0) throw new Error('DATA.md has no "Every table and its fields" section')
  const end = markdown.indexOf('\n## ', start + 1)
  const listed = new Map<string, string[]>()
  for (const line of markdown.slice(start, end < 0 ? undefined : end).split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim())
    const table = /^`([a-z_]+\.[a-z_]+)`$/.exec(cells[1] ?? '')
    if (table === null) continue
    listed.set(table[1]!, (cells[2] ?? '').split(',').map((field) => field.trim()).filter((field) => field.length > 0))
  }
  return listed
}

const created = createdTables(migrationFiles())

describe('DATA.md names every table the migrations create', () => {
  it('finds tables in every schema', () => {
    for (const schema of ['public', 'app', 'api_records', 'private_files']) expect(created.some((table) => table.startsWith(`${schema}.`)), schema).toBe(true)
  })

  it('names each one', () => {
    const missing = created.filter((table) => !named(doc, table))
    expect(missing, `created by a migration but not named in docs/DATA.md: ${missing.join(', ')}`).toEqual([])
  })

  it('lists each one, and nothing else, with its fields', () => {
    expect([...listedFields(doc).keys()].sort()).toEqual(created)
  })

  it('fails for a migration that creates a table the document does not name', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-data-'))
    try {
      const extra = path.join(dir, '20991231000000_demo.sql')
      fs.writeFileSync(extra, '-- create table public.organisations ();\ncreate table if not exists app.demo_unnamed (id uuid primary key);\ncreate table public.demo_kept (id uuid);\n')
      expect(createdTables([extra]).filter((table) => !named(doc, table))).toEqual(['app.demo_unnamed', 'public.demo_kept'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    beforeAll(async () => {
      db = await open()
    }, 120_000)
    afterAll(async () => {
      await db?.close()
    })

    it('lists every field of every table, in order, as the catalog holds them', async () => {
      const rows = await db.superuser(
        `select c.table_schema || '.' || c.table_name as name, array_agg(c.column_name::text order by c.ordinal_position) as fields
           from information_schema.columns c
           join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
          where c.table_schema in ('public', 'app', 'api_records', 'private_files')
          group by 1 order by 1`,
      )
      const catalog = new Map(rows.map((row) => [String(row['name']), row['fields'] as string[]]))
      const listed = listedFields(doc)
      expect([...listed.keys()].sort()).toEqual([...catalog.keys()].sort())
      for (const [table, fields] of catalog) expect(listed.get(table), `docs/DATA.md, "Every table and its fields": ${table}`).toEqual(fields)
    })
  })
}

suite('DATA.md fields against the migrated database (PGlite)', createTestDatabase)
if (process.env['IDENTLAYER_TEST_DATABASE_URL']) suite('DATA.md fields against a real Postgres', () => createServerTestDatabase(process.env['IDENTLAYER_TEST_DATABASE_URL']!))
