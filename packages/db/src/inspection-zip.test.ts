/**
 * One ZIP per inspection pack (parity pass, 10 December 2026): the local
 * store, PGlite with every migration applied (files_one_zip_per_pack,
 * 20261210294500_one_zip_per_inspection_pack.sql), and a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set (there the concurrent writes run on
 * separate connections at once).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildManifest, createLocalStore, InspectionZipExistsError, IssuedFileRefusedError, localStoreAtomically, type Store } from '@identlayer/core'
import { agent, officer, ORG, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const bytes = (text: string) => new TextEncoder().encode(text)

async function pack(store: Store, orgId = ORG) {
  const manifest = buildManifest([{ path: 'index.json', bytes: bytes(`{"demo":"${crypto.randomUUID()}"}`) }])
  return store.files.append(officer, orgId, { kind: 'inspection_pack', subjectId: orgId, manifest, rootHash: manifest.rootHash, storagePath: `inspection/${orgId}/${manifest.rootHash}`, retainUntil: null })
}

function zipOf(packId: string, label: string = crypto.randomUUID()) {
  const manifest = buildManifest([{ path: 'inspection-pack.zip', bytes: bytes(`demo zip ${label}`) }])
  return { kind: 'inspection_pack_zip' as const, subjectId: packId, manifest, rootHash: manifest.rootHash, storagePath: `inspection-zips/${ORG}/${manifest.rootHash}`, retainUntil: null }
}

/** The rules every store keeps: a second ZIP is refused, eight at once leave one, other packs are free. */
async function oneZip(write: () => Store, read: Store) {
  const first = await pack(write())
  await write().files.append(officer, ORG, zipOf(first.id))
  await expect(write().files.append(officer, ORG, zipOf(first.id))).rejects.toThrow(InspectionZipExistsError)

  const second = await pack(write())
  const outcomes = await Promise.allSettled(Array.from({ length: 8 }, (_, index) => write().files.append(officer, ORG, zipOf(second.id, String(index)))))
  expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1)
  for (const outcome of outcomes) if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(InspectionZipExistsError)

  /* Each pack has exactly one ZIP; another pack still takes its own. */
  const third = await pack(write())
  await write().files.append(officer, ORG, zipOf(third.id))
  for (const packId of [first.id, second.id, third.id]) expect(await read.files.list(ORG, { kind: 'inspection_pack_zip', subjectId: packId })).toHaveLength(1)
}

describe('one ZIP per inspection pack (local store)', () => {
  it('refuses a second ZIP, and of eight at once writes one', async () => {
    const store = await createLocalStore()
    await seedContractFixture({ store, addUsers: async () => undefined, close: async () => undefined })
    await oneZip(() => store, store)
  })

  it('keeps the rule inside a transaction too', async () => {
    const store = await createLocalStore()
    await seedContractFixture({ store, addUsers: async () => undefined, close: async () => undefined })
    const first = await pack(store)
    await store.files.append(officer, ORG, zipOf(first.id))
    const atomically = localStoreAtomically(store)
    if (atomically === null) throw new Error('The local store should have its own transactions')
    await expect(atomically(() => store.files.append(officer, ORG, zipOf(first.id)))).rejects.toThrow(InspectionZipExistsError)
    expect(await store.files.list(ORG, { kind: 'inspection_pack_zip', subjectId: first.id })).toHaveLength(1)
  })
})

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store
    const asOfficer = () => createPostgresStore(db.client, { identity: { kind: 'user', userId: officer.userId, aal: 'aal2' }, callerAal: () => 'aal2' })

    beforeEach(async () => {
      db = await open()
      service = createPostgresStore(db.client)
      await seedContractFixture({
        store: service,
        async addUsers(ids) {
          for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
    })

    afterEach(async () => {
      await db.close()
    })

    it('refuses a second ZIP for the officer, and of eight at once writes one', async () => {
      await oneZip(asOfficer, service)
    })

    it('refuses it for the service role and the table owner too', async () => {
      /*
       * The service role names the person who exported the pack (created_by):
       * since the dbwrites pass a pack naming nobody is refused for every role
       * (app.files_pack_by_decider, IL002). The server's store names the
       * caller it is given (below).
       */
      const asService = async (orgId: string, kind: 'inspection_pack' | 'inspection_pack_zip', subjectId: string, label: string) => {
        const manifest = buildManifest([{ path: 'index.json', bytes: bytes(`{"demo":"${label}"}`) }])
        return db.client.transaction(async (tx) => {
          await tx.query(`select set_config('role', 'service_role', true)`)
          const [row] = await tx.query(
            `insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by)
             values ($1::uuid, $2::public.file_kind, $3::public.file_subject_kind, $4::uuid, $5::text::jsonb, $6, $7, $8::uuid) returning id::text as id`,
            [orgId, kind, kind === 'inspection_pack' ? 'organisation' : 'file', subjectId, JSON.stringify(manifest), manifest.rootHash, `inspection/${orgId}/${manifest.rootHash}`, officer.userId],
          )
          return String(row!['id'])
        })
      }
      const first = await asService(ORG, 'inspection_pack', ORG, 'pack-1')
      await asService(ORG, 'inspection_pack_zip', first, 'zip-1')
      expect(await asService(ORG, 'inspection_pack_zip', first, 'zip-2').then(() => 'succeeded').catch((error: unknown) => sqlState(error) ?? 'error')).toBe('23505')
      /*
       * The server's store names the caller as the person who exported the
       * pack (store pass, 11 December 2026): the approved officer passes;
       * an agent is refused before the database is asked, and the database
       * refuses a row naming them too (IL002).
       */
      expect((await pack(service)).kind).toBe('inspection_pack')
      await expect(service.files.append(agent, ORG, zipOf(first))).rejects.toBeInstanceOf(IssuedFileRefusedError)
      const named = await db.client
        .transaction(async (tx) => {
          await tx.query(`select set_config('role', 'service_role', true)`)
          const manifest = buildManifest([{ path: 'index.json', bytes: bytes('{"demo":"agent"}') }])
          await tx.query(
            `insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by)
             values ($1::uuid, 'inspection_pack', 'organisation', $1::uuid, $2::text::jsonb, $3, $4, $5::uuid)`,
            [ORG, JSON.stringify(manifest), manifest.rootHash, `inspection/${ORG}/${manifest.rootHash}`, agent.userId],
          )
        })
        .then(() => 'succeeded')
        .catch((error: unknown) => sqlState(error) ?? 'error')
      expect(named).toBe('IL002')
      const zip = zipOf(first)
      const code = await db
        .superuser(
          `insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path) values ($1::uuid, 'inspection_pack_zip', 'file', $2::uuid, $3::text::jsonb, $4, $5)`,
          [ORG, first, JSON.stringify(zip.manifest), zip.rootHash, zip.storagePath],
        )
        .then(() => 'succeeded')
        .catch((error: unknown) => sqlState(error) ?? 'error')
      expect(code).toBe('23505')
    })
  })
}

suite('one ZIP per inspection pack (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('one ZIP per inspection pack (Postgres server)', () => createServerTestDatabase(serverUrl))
