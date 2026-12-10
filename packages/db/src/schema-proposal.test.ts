/**
 * docs/SCHEMA_PROPOSAL.md, "Tables in the migrations", against
 * supabase/migrations (docs pass, 10 December 2026).
 *
 *  - Every table a migration creates is listed, and every listed table is
 *    created by a migration: read from the migration text, so a new
 *    `create table` fails here before anything runs.
 *  - The same against the migrated database's catalog (PGlite, or a real
 *    server with IDENTLAYER_TEST_DATABASE_URL), so a table made in a loop or
 *    under a name the text does not show is not missed.
 *  - Each listed owner, row-level security and append-only rule matches the
 *    catalog: "yes" means a row trigger that calls app.reject_change on update
 *    and delete; "no" means no such trigger; "on, forced" and "off" are
 *    relrowsecurity and relforcerowsecurity.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, migrationFiles, SUPABASE_DIR, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const DOC = path.resolve(SUPABASE_DIR, '..', 'docs', 'SCHEMA_PROPOSAL.md')
const SCHEMAS = ['public', 'app', 'api_records', 'private_files'] as const

interface Listed {
  table: string
  migration: string
  owner: string
  rls: string
  appendOnly: string
}

/** The rows of every table under "## Tables in the migrations", up to the next "## " head. */
function listedTables(markdown: string): Listed[] {
  const start = markdown.indexOf('\n## Tables in the migrations')
  if (start < 0) throw new Error('SCHEMA_PROPOSAL.md has no "Tables in the migrations" section')
  const end = markdown.indexOf('\n## ', start + 1)
  const section = markdown.slice(start, end < 0 ? undefined : end)
  const rows: Listed[] = []
  for (const line of section.split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim())
    const name = /^`([a-z_]+\.[a-z_]+)`$/.exec(cells[1] ?? '')
    if (name === null) continue
    rows.push({
      table: name[1]!,
      migration: (cells[2] ?? '').replace(/`/g, ''),
      owner: (cells[3] ?? '').replace(/`/g, ''),
      rls: cells[4] ?? '',
      appendOnly: cells[5] ?? '',
    })
  }
  return rows
}

/** Tables a migration's text creates, by the migration that creates them. Comments are dropped first. */
function createdTables(files: readonly string[]): Map<string, string> {
  const found = new Map<string, string>()
  for (const file of files) {
    const sql = fs
      .readFileSync(file, 'utf8')
      .replace(/--[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
    for (const match of sql.matchAll(/\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?("?[a-z_]+"?)\s*\.\s*("?[a-z_]+"?)/gi)) {
      const name = `${match[1]!.replace(/"/g, '')}.${match[2]!.replace(/"/g, '')}`.toLowerCase()
      if (!found.has(name)) found.set(name, path.basename(file))
    }
  }
  return found
}

const doc = fs.readFileSync(DOC, 'utf8')
const listed = listedTables(doc)

/** The tables named between "except" and "also refuses" in the paragraph that names `app.refuse_write_when_held`. */
function heldExceptions(markdown: string): string[] {
  const paragraph = markdown.split('\n').find((line) => line.includes('app.refuse_write_when_held')) ?? ''
  const tail = /except (.*?) also refuses/.exec(paragraph)?.[1] ?? ''
  return [...tail.matchAll(/`([a-z_]+\.[a-z_]+)`/g)].map((match) => match[1]!).sort()
}
const created = createdTables(migrationFiles())

describe('SCHEMA_PROPOSAL.md lists every table the migrations create', () => {
  it('reads a table for each schema', () => {
    for (const schema of SCHEMAS) expect(listed.some((row) => row.table.startsWith(`${schema}.`)), schema).toBe(true)
    expect(new Set(listed.map((row) => row.table)).size).toBe(listed.length)
  })

  it('lists every created table, and nothing no migration creates', () => {
    const names = new Set(listed.map((row) => row.table))
    const missing = [...created.keys()].filter((table) => !names.has(table))
    expect(missing, `created by a migration but not in docs/SCHEMA_PROPOSAL.md: ${missing.join(', ')}`).toEqual([])
    expect(listed.map((row) => row.table).filter((table) => !created.has(table))).toEqual([])
  })

  it('states the number of tables it lists', () => {
    const stated = [...doc.matchAll(/create (\d+) tables/g)].map((match) => Number(match[1]))
    expect(stated.length).toBeGreaterThan(0)
    for (const count of stated) expect(count).toBe(listed.length)
  })

  it('names the migration that first creates each table', () => {
    for (const row of listed) expect(row.migration, row.table).toBe(created.get(row.table))
  })

  it('fails for a migration that creates a table the document does not list', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-schema-proposal-'))
    try {
      const extra = path.join(dir, '20991231000000_demo.sql')
      fs.writeFileSync(extra, "-- create table public.in_a_comment ();\ncreate table if not exists app.demo_unlisted (id uuid primary key);\n")
      const names = new Set(listed.map((row) => row.table))
      expect([...createdTables([extra]).keys()].filter((table) => !names.has(table))).toEqual(['app.demo_unlisted'])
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

    async function catalog() {
      return (await db.superuser(
        `select n.nspname || '.' || c.relname as name,
                pg_get_userbyid(c.relowner) as owner,
                c.relrowsecurity as rls,
                c.relforcerowsecurity as forced,
                exists (
                  select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                  where t.tgrelid = c.oid and not t.tgisinternal and p.proname = 'reject_change'
                    and (t.tgtype & 1) = 1 and (t.tgtype & 8) = 8 and (t.tgtype & 16) = 16
                ) as append_only,
                exists (
                  select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                  where t.tgrelid = c.oid and not t.tgisinternal and p.proname = 'reject_change' and (t.tgtype & 32) = 32
                ) as no_truncate,
                exists (
                  select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                  where t.tgrelid = c.oid and not t.tgisinternal and (t.tgtype & 1) = 1 and (t.tgtype & 24) <> 0
                    and p.proname not in ('reject_change', 'refuse_write_when_held', 'reject_org_change', 'reject_id_change')
                ) as guard,
                exists (
                  select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                  where t.tgrelid = c.oid and not t.tgisinternal and p.proname = 'refuse_write_when_held'
                ) as held
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where c.relkind in ('r', 'p') and n.nspname = any ($1::text[])
         order by 1`,
        [`{${SCHEMAS.join(',')}}`],
      )) as Array<{ name: string; owner: string; rls: boolean; forced: boolean; append_only: boolean; no_truncate: boolean; guard: boolean; held: boolean }>
    }

    it('the migrated database holds exactly the listed tables', async () => {
      const tables = (await catalog()).map((row) => row.name)
      expect(tables).toEqual(listed.map((row) => row.table).sort())
    })

    it('each table has the owner, row-level security and append-only rule the document gives', async () => {
      const byName = new Map((await catalog()).map((row) => [row.name, row]))
      for (const row of listed) {
        const actual = byName.get(row.table)
        expect(actual, row.table).toBeDefined()
        if (actual === undefined) continue
        expect(row.owner, row.table).toBe(actual.owner)
        expect(row.rls, row.table).toBe(actual.rls && actual.forced ? 'on, forced' : !actual.rls && !actual.forced ? 'off' : 'on, not forced')
        expect(['yes', 'guarded', 'no'], row.table).toContain(row.appendOnly)
        expect(row.appendOnly === 'yes', `${row.table}: append-only`).toBe(actual.append_only)
        if (row.appendOnly !== 'no' && row.table !== 'public.parties' && row.table !== 'public.deals') expect(actual.no_truncate, `${row.table}: truncate`).toBe(true)
        /* Docs review: "guarded" means a trigger lets only named changes through, so a row trigger on update or delete must exist besides the generic ones. */
        if (row.appendOnly === 'guarded') expect(actual.guard, `${row.table}: guarded needs a guard trigger`).toBe(true)
      }
    })

    it('the public tables the held-organisation refusal leaves out are the ones the document names', async () => {
      const unheld = (await catalog()).filter((row) => row.name.startsWith('public.') && !row.held).map((row) => row.name)
      expect(heldExceptions(doc)).toEqual(unheld.sort())
    })
  })
}

suite('the document against the migrated database (PGlite)', createTestDatabase)
const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('the document against the migrated database (Postgres server)', () => createServerTestDatabase(serverUrl))
