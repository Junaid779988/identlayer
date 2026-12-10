/**
 * Accepted list snapshots kept outside the process (hardening, question 139):
 * a snapshot accepted by one instance is the list in use for the next run on
 * another, so the 80 per cent rule refuses a short download in a serverless
 * deployment too. On PGlite with every migration (and a Postgres server when
 * IDENTLAYER_TEST_DATABASE_URL is set), and on the local file.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { acceptSnapshot, buildSnapshot, type ListEntry } from '@identlayer/core'
import { sqlState } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { createFileListSnapshots, createPostgresListSnapshots, ListSnapshotIntegrityError } from './list-snapshots'
import type { ListSnapshotStore } from './run'

const entries = (n: number): ListEntry[] => Array.from({ length: n }, (_, i) => ({ ref: `DEMO-L-${String(i).padStart(4, '0')}`, kind: 'individual', names: [`Demo Listed Person ${i}`] }))
const snapshot = (n: number, at: string) => buildSnapshot({ listId: 'demo.list', sourceUrl: 'https://lists.demo.example/list.xml', fetchedAt: at, entries: entries(n) })

/** The rule across two instances: one accepts and keeps, the other reads it back and refuses a short download. */
async function acrossInstances(first: ListSnapshotStore, second: ListSnapshotStore) {
  expect(await second.latest('demo.list')).toBeNull()
  const kept = acceptSnapshot(await first.latest('demo.list'), snapshot(100, '2026-12-10T01:00:00.000Z'))
  expect(kept.accepted).toBe(true)
  if (!kept.accepted) return
  await first.save(kept.snapshot)
  const inUse = await second.latest('demo.list')
  expect(inUse?.versionHash).toBe(kept.snapshot.versionHash)
  expect(inUse?.entries).toHaveLength(100)
  expect(acceptSnapshot(inUse, snapshot(79, '2026-12-11T01:00:00.000Z')).accepted).toBe(false)
  const next = acceptSnapshot(inUse, snapshot(80, '2026-12-11T01:00:00.000Z'))
  expect(next.accepted).toBe(true)
  if (next.accepted) await second.save(next.snapshot)
  expect((await first.latest('demo.list'))?.entries).toHaveLength(80)
  /* A snapshot whose hash does not match its entries is never kept. */
  await expect(first.save({ ...snapshot(5, '2026-12-12T01:00:00.000Z'), versionHash: '0'.repeat(64) })).rejects.toBeInstanceOf(ListSnapshotIntegrityError)
}

/*
 * Each test opens a database with every migration applied. On PGlite under a
 * full parallel run that alone took over vitest's 5 second default (integration
 * of 10 December 2026), so these take the same allowance as the other
 * database-opening tests (sumsub, billing, settings-lock).
 */
const OPENS_A_DATABASE = 120_000

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    it('a snapshot accepted on one instance is the list in use on another', async () => {
      db = await open()
      const opened = db
      await acrossInstances(createPostgresListSnapshots(() => opened.client), createPostgresListSnapshots(() => opened.client))
    }, OPENS_A_DATABASE)

    it('is append-only, closed to everyone signed in, and checked again when read', async () => {
      db = await open()
      const opened = db
      const store = createPostgresListSnapshots(() => opened.client)
      await store.save(snapshot(3, '2026-12-10T01:00:00.000Z'))
      const as = (role: string, sql: string) =>
        opened.client
          .transaction(async (tx) => {
            await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', $2::text, true)`, [JSON.stringify({ role }), role])
            return tx.query(sql)
          })
          .then(() => 'ok', (error: unknown) => sqlState(error))
      expect(await as('service_role', `update app.list_snapshots set entry_count = entry_count`)).toBe('42501')
      expect(await as('service_role', `delete from app.list_snapshots`)).toBe('42501')
      for (const role of ['authenticated', 'anon']) expect(await as(role, `select * from app.list_snapshots`)).toBe('42501')
      await expect(opened.superuser(`update app.list_snapshots set entry_count = entry_count`)).rejects.toThrow(/append-only/)
      /* Changed behind the app's back (the trigger turned off by a superuser): refused when read. */
      await opened.superuser(`alter table app.list_snapshots disable trigger list_snapshots_append_only`)
      await opened.superuser(`update app.list_snapshots set entries = jsonb_build_array(entries->0), entry_count = 1`)
      await expect(store.latest('demo.list')).rejects.toBeInstanceOf(ListSnapshotIntegrityError)
    }, OPENS_A_DATABASE)
  })
}

suite('list snapshots (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('list snapshots (Postgres server)', () => createServerTestDatabase(serverUrl))

describe('list snapshots (local file)', () => {
  it('a snapshot accepted by one process is the list in use for the next', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-lists-'))
    try {
      const file = path.join(dir, 'lists.json')
      await acrossInstances(createFileListSnapshots(file), createFileListSnapshots(file))
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('list snapshots (local file), review', () => {
  it('a damaged file is an error, never an empty list that lets any download through', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-review-lists-'))
    try {
      const file = path.join(dir, 'lists.json')
      const store = createFileListSnapshots(file)
      await store.save(snapshot(100, '2026-12-10T01:00:00.000Z'))
      fs.writeFileSync(file, '{"demo.list": {', 'utf8')
      /* Before the review a file that did not parse read as "no list in use", so a download of 1 entry was accepted. */
      await expect(store.latest('demo.list')).rejects.toThrow()
      await expect(store.save(snapshot(1, '2026-12-11T01:00:00.000Z'))).rejects.toThrow()
      expect(fs.readFileSync(file, 'utf8')).toBe('{"demo.list": {')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
