/**
 * The share and issued file rules, the same in the local store and the
 * database (shares pass, 11 December 2026).
 *
 * Before this pass the local store's shares.append checked only the decider
 * rule: a share of a file that is not a buyer file, to an organisation that
 * is not a developer (or to the brokerage itself), to a developer made by
 * sign-up that the platform team has not confirmed, naming no consent or a
 * consent of another organisation, or a second share of one file with one
 * developer were all written. Its files.append let the brokerage's owner add
 * a ZIP to any inspection pack, and recorded no issuer. And a share could be
 * withdrawn twice. Each case below is run on the local store and on the
 * Postgres store bound to the person (row-level security applies, as through
 * the Data API), on PGlite with every migration and, when
 * IDENTLAYER_TEST_DATABASE_URL is set, on a real server, where the concurrent
 * withdrawals run on separate connections at once.
 *
 * The rules and their migrations: ShareRefusedError in core store.ts;
 * app.is_own_pack and files_insert (20261210270000_owner_inspection_pack.sql,
 * 20261211193000_buyer_file_rows_by_decider.sql); app.files_rendition_subject
 * (20261209150100_bound_store_coverage.sql); events_one_share_withdrawal
 * (20261211224000_one_share_withdrawal.sql).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildManifest,
  createLocalStore,
  hashCanonical,
  IssuedFileRefusedError,
  RenditionSubjectError,
  ShareRefusedError,
  ShareWithdrawnError,
  type Caller,
  type ShareRefusal,
  type Store,
} from '@identlayer/core'
import { agent, DEV_ORG, id, officer, ORG, OTHER_ORG, owner, PARTY, PLATFORM_ORG, platformAdmin, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const bytes = (text: string) => new TextEncoder().encode(text)
const SIGNED_UP_DEV = id('org-developer-signed-up')

interface World {
  /** The store as `who` writes through it: the local store itself, or the Postgres store bound to them. */
  as(who: Caller): Store
  /** The store as the server reads it. */
  service: Store
  /** Who issued a file, as the store keeps it (never read back through the Store). */
  issuer(fileId: string): Promise<string | null>
  close(): Promise<void>
}

/** What a write came to: 'ok', a share refusal's reason, or the error's name. */
async function outcome(write: () => Promise<unknown>): Promise<string> {
  try {
    await write()
    return 'ok'
  } catch (error) {
    if (error instanceof ShareRefusedError) return error.reason
    return error instanceof Error ? error.name : String(error)
  }
}

async function fixture(world: World) {
  const { service } = world
  /* A developer made by sign-up (question 144), and the platform's owner who may confirm one. */
  await service.organisations.insert({ id: SIGNED_UP_DEV, type: 'developer', name: 'Demo Signed Up Developments', slug: 'demo-signed-up', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
  await service.memberships.insert(PLATFORM_ORG, { userId: platformAdmin.userId, role: 'owner', mfaRequired: true })
  await service.events.append(SIGNED_UP_DEV, { subjectType: 'organisation', subjectId: SIGNED_UP_DEV, kind: 'organisation.created', actor: 'system:sign_up', summary: 'Organisation created', payloadHash: hashCanonical({ type: 'developer' }), officerOnly: false })
  const consent = await service.events.append(ORG, { subjectType: 'party', subjectId: PARTY, kind: 'consent.share_with_developer', actor: officer.userId, summary: 'Demo consent', payloadHash: hashCanonical({ consent: true }), officerOnly: false })
  const elsewhere = await service.events.append(DEV_ORG, { subjectType: 'organisation', subjectId: DEV_ORG, kind: 'note.added', actor: 'system:demo', summary: 'Demo note', payloadHash: hashCanonical({ note: true }), officerOnly: false })
  return { consent: consent.hash, elsewhere: elsewhere.hash }
}

let n = 0
function issued(kind: 'buyer_file' | 'buyer_file_pdf' | 'inspection_pack' | 'inspection_pack_zip', subjectId: string) {
  const manifest = buildManifest([{ path: 'index.json', bytes: bytes(`{"demo":"${kind}-${n++}"}`) }])
  return { kind, subjectId, manifest, rootHash: manifest.rootHash, storagePath: `files/${ORG}/${manifest.rootHash}`, retainUntil: null }
}

/** Every case, in order on one world: [name, write, expected]. */
async function shareCases(world: World): Promise<Array<[string, string, string]>> {
  const { consent, elsewhere } = await fixture(world)
  const write = world.as(officer)
  const file = await write.files.append(officer, ORG, issued('buyer_file', PARTY))
  const second = await write.files.append(officer, ORG, issued('buyer_file', PARTY))
  const pack = await write.files.append(officer, ORG, issued('inspection_pack', ORG))
  const share = (fileId: string, toOrgId: string, consentEventId: string | null) => outcome(() => write.shares.append(officer, ORG, { fileId, toOrgId, consentEventId }))
  const results: Array<[string, string, string]> = []
  const run = async (name: string, attempt: () => Promise<string>, expected: ShareRefusal | 'ok') => {
    results.push([name, await attempt(), expected])
  }
  await run('a file that does not exist', () => share(id('no-such-file'), DEV_ORG, consent), 'not_a_buyer_file')
  await run('an inspection pack', () => share(pack.id, DEV_ORG, consent), 'not_a_buyer_file')
  await run('to another brokerage', () => share(file.id, OTHER_ORG, consent), 'not_a_developer')
  await run('to the brokerage itself', () => share(file.id, ORG, consent), 'not_a_developer')
  await run('to no organisation', () => share(file.id, id('no-such-org'), consent), 'not_a_developer')
  await run('to a developer made by sign-up, not confirmed', () => share(file.id, SIGNED_UP_DEV, consent), 'developer_not_confirmed')
  await run('naming no consent', () => share(file.id, DEV_ORG, null), 'consent_not_found')
  await run('naming a consent the brokerage does not hold', () => share(file.id, DEV_ORG, hashCanonical({ never: 'written' })), 'consent_not_found')
  await run('naming an event of another organisation', () => share(file.id, DEV_ORG, elsewhere), 'consent_not_found')
  await run('a buyer file to a confirmed developer, with the buyer’s consent', () => share(file.id, DEV_ORG, consent), 'ok')
  await run('the same file to the same developer again', () => share(file.id, DEV_ORG, consent), 'already_shared')
  await run('another version of the file to the same developer', () => share(second.id, DEV_ORG, consent), 'ok')
  /* The platform team confirms the signed-up developer (organisation.developer_confirmed by a platform owner). */
  await world.service.events.append(SIGNED_UP_DEV, { subjectType: 'organisation', subjectId: SIGNED_UP_DEV, kind: 'organisation.developer_confirmed', actor: platformAdmin.userId, summary: 'Developer confirmed', payloadHash: hashCanonical({ confirmed: true }), officerOnly: false })
  await run('to the developer made by sign-up, once confirmed', () => share(file.id, SIGNED_UP_DEV, consent), 'ok')
  return results
}

async function zipCases(world: World): Promise<Array<[string, string, string]>> {
  await fixture(world)
  const results: Array<[string, string, string]> = []
  const officersPack = await world.as(officer).files.append(officer, ORG, issued('inspection_pack', ORG))
  const ownersPack = await world.as(owner).files.append(owner, ORG, issued('inspection_pack', ORG))
  const otherOwnersPack = await world.as(owner).files.append(owner, ORG, issued('inspection_pack', ORG))
  results.push(['the owner’s ZIP of the officer’s pack', await outcome(() => world.as(owner).files.append(owner, ORG, issued('inspection_pack_zip', officersPack.id))), IssuedFileRefusedError.name])
  results.push(['the owner’s ZIP of the owner’s own pack', await outcome(() => world.as(owner).files.append(owner, ORG, issued('inspection_pack_zip', ownersPack.id))), 'ok'])
  results.push(['the officer’s ZIP of the owner’s pack', await outcome(() => world.as(officer).files.append(officer, ORG, issued('inspection_pack_zip', otherOwnersPack.id))), 'ok'])
  results.push(['the officer’s pack names the officer', (await world.issuer(officersPack.id)) ?? 'nobody', officer.userId])
  results.push(['the owner’s pack names the owner', (await world.issuer(ownersPack.id)) ?? 'nobody', owner.userId])
  /* The issuer is recorded, never read back (as the database's created_by), so a returned row has no createdBy. */
  results.push(['a returned file has no createdBy', String('createdBy' in ((await world.service.files.get(ORG, ownersPack.id)) ?? {})), 'false'])
  return results
}

async function withdrawalCases(world: World): Promise<Array<[string, string, string]>> {
  const { consent } = await fixture(world)
  const write = world.as(officer)
  const file = await write.files.append(officer, ORG, issued('buyer_file', PARTY))
  const share = await write.shares.append(officer, ORG, { fileId: file.id, toOrgId: DEV_ORG, consentEventId: consent })
  const withdraw = () => world.service.events.append(ORG, { subjectType: 'share', subjectId: share.id, kind: 'file.share_withdrawn', actor: officer.userId, summary: 'Sharing of a buyer file withdrawn', payloadHash: hashCanonical({ fileId: file.id }), officerOnly: false })
  const outcomes = await Promise.allSettled(Array.from({ length: 6 }, () => withdraw()))
  const results: Array<[string, string, string]> = []
  results.push(['of six withdrawals at once, one is written', String(outcomes.filter((item) => item.status === 'fulfilled').length), '1'])
  results.push(['the others are refused as already withdrawn', String(outcomes.every((item) => item.status === 'fulfilled' || item.reason instanceof ShareWithdrawnError)), 'true'])
  results.push(['one withdrawal event on record', String((await world.service.events.list(officer, ORG, { kind: 'file.share_withdrawn', subjectId: share.id })).length), '1'])
  /* Another share is withdrawn on its own. */
  const other = await write.files.append(officer, ORG, issued('buyer_file', PARTY))
  const otherShare = await write.shares.append(officer, ORG, { fileId: other.id, toOrgId: DEV_ORG, consentEventId: consent })
  results.push(['another share’s withdrawal', await outcome(() => world.service.events.append(ORG, { subjectType: 'share', subjectId: otherShare.id, kind: 'file.share_withdrawn', actor: officer.userId, summary: 'Sharing of a buyer file withdrawn', payloadHash: hashCanonical({ fileId: other.id }), officerOnly: false })), 'ok'])
  /*
   * Only an event about the share withdraws it (app.share_withdrawn asks
   * subject_type = 'share', 20261209150200_withdrawn_shares.sql). An event of
   * the same kind about something else that carries the share's id withdraws
   * nothing, so it must not take the share's one withdrawal either: before the
   * review of the shares pass it did, and the share could then never be
   * withdrawn while the developer kept the file (review, 11 December 2026).
   */
  const third = await write.files.append(officer, ORG, issued('buyer_file', PARTY))
  const thirdShare = await write.shares.append(officer, ORG, { fileId: third.id, toOrgId: DEV_ORG, consentEventId: consent })
  results.push(['an event of that kind about another subject type naming the share', await outcome(() => world.service.events.append(ORG, { subjectType: 'party', subjectId: thirdShare.id, kind: 'file.share_withdrawn', actor: officer.userId, summary: 'Demo mistyped withdrawal', payloadHash: hashCanonical({ fileId: third.id }), officerOnly: false })), 'ok'])
  results.push(['the share is still withdrawn by its own event', await outcome(() => world.service.events.append(ORG, { subjectType: 'share', subjectId: thirdShare.id, kind: 'file.share_withdrawn', actor: officer.userId, summary: 'Sharing of a buyer file withdrawn', payloadHash: hashCanonical({ fileId: third.id }), officerOnly: false })), 'ok'])
  return results
}

/*
 * A rendition names a file of the kind it renders, in the same organisation:
 * app.files_rendition_subject (IL004, 20261209150100_bound_store_coverage.sql)
 * and, since the shares leftovers pass (11 December 2026), the local store
 * (RenditionSubjectError in core store.ts). Before, the local store wrote a
 * ZIP about a buyer file and a PDF about a pack.
 */
async function renditionCases(world: World): Promise<Array<[string, string, string]>> {
  await fixture(world)
  const write = world.as(officer)
  const file = await write.files.append(officer, ORG, issued('buyer_file', PARTY))
  const pack = await write.files.append(officer, ORG, issued('inspection_pack', ORG))
  const otherPack = await write.files.append(officer, ORG, issued('inspection_pack', ORG))
  const append = (kind: 'buyer_file_pdf' | 'inspection_pack_zip', subjectId: string) => outcome(() => write.files.append(officer, ORG, issued(kind, subjectId)))
  const refused = RenditionSubjectError.name
  const results: Array<[string, string, string]> = []
  results.push(['a PDF about a buyer file', await append('buyer_file_pdf', file.id), 'ok'])
  results.push(['a PDF about an inspection pack', await append('buyer_file_pdf', pack.id), refused])
  results.push(['a PDF about a file that does not exist', await append('buyer_file_pdf', id('no-such-file')), refused])
  results.push(['a PDF about a PDF', await append('buyer_file_pdf', (await write.files.list(ORG, { kind: 'buyer_file_pdf' }))[0]?.id ?? id('none')), refused])
  results.push(['a ZIP about a buyer file', await append('inspection_pack_zip', file.id), refused])
  results.push(['a ZIP about a file that does not exist', await append('inspection_pack_zip', id('no-such-pack')), refused])
  results.push(['a ZIP about an inspection pack', await append('inspection_pack_zip', pack.id), 'ok'])
  results.push(['a ZIP about another pack', await append('inspection_pack_zip', otherPack.id), 'ok'])
  /* Another organisation's pack is not a file of this one. */
  results.push(['a PDF naming a buyer file id of no file here', await append('buyer_file_pdf', OTHER_ORG), refused])
  /*
   * Review of the shares leftovers pass: someone who may not issue files is
   * refused as such by both stores (the Postgres store's early decidersOf
   * check, the local store's), whatever file they name; the owner, who may
   * export packs, meets the rendition rule.
   */
  results.push(['the agent’s PDF about an inspection pack', await outcome(() => world.as(agent).files.append(agent, ORG, issued('buyer_file_pdf', pack.id))), IssuedFileRefusedError.name])
  results.push(['the agent’s ZIP about a buyer file', await outcome(() => world.as(agent).files.append(agent, ORG, issued('inspection_pack_zip', file.id))), IssuedFileRefusedError.name])
  results.push(['the owner’s ZIP about a buyer file', await outcome(() => world.as(owner).files.append(owner, ORG, issued('inspection_pack_zip', file.id))), refused])
  return results
}

const SUITES: Array<[string, (world: World) => Promise<Array<[string, string, string]>>]> = [
  ['share rules', shareCases],
  ['the owner’s ZIP and the issuer', zipCases],
  ['one withdrawal per share', withdrawalCases],
  ['a rendition is about a file of the kind it renders', renditionCases],
]

async function localWorld(): Promise<World> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'identlayer-shares-parity-'))
  const file = path.join(dir, 'store.json')
  const store = await createLocalStore({ path: file })
  await seedContractFixture({ store, addUsers: async () => undefined, close: async () => undefined })
  return {
    as: () => store,
    service: store,
    async issuer(fileId) {
      /* The saved file holds the stored row, createdBy included. */
      const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { files: Array<Record<string, unknown>> } }
      const row = saved.collections.files.find((item) => item['id'] === fileId)
      return typeof row?.['createdBy'] === 'string' ? row['createdBy'] : null
    },
    close: async () => fs.rmSync(dir, { recursive: true, force: true }),
  }
}

function postgresWorld(open: () => Promise<TestDatabase>): () => Promise<World> {
  return async () => {
    const db = await open()
    const service = createPostgresStore(db.client)
    await seedContractFixture({
      store: service,
      async addUsers(ids) {
        for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
      },
      close: async () => undefined,
    })
    return {
      as: (who) => createPostgresStore(db.client, { identity: { kind: 'user', userId: who.userId, aal: 'aal2' }, callerAal: () => 'aal2' }),
      service,
      async issuer(fileId) {
        const [row] = await db.superuser(`select created_by::text as created_by from public.files where id = $1::uuid`, [fileId])
        return (row?.['created_by'] as string | null | undefined) ?? null
      },
      close: () => db.close(),
    }
  }
}

function suite(name: string, open: () => Promise<World>) {
  describe(name, () => {
    for (const [title, cases] of SUITES) {
      it(title, async () => {
        const world = await open()
        try {
          const results = await cases(world)
          for (const [label, got, expected] of results) expect(got, label).toBe(expected)
        } finally {
          await world.close()
        }
      }, 120_000)
    }
  })
}

suite('share and issued file rules (local store)', localWorld)
suite('share and issued file rules (Postgres store on PGlite)', postgresWorld(createTestDatabase))

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('share and issued file rules (Postgres server)', postgresWorld(() => createServerTestDatabase(serverUrl)))

/* Each case expects one value in every store, so a difference between the stores fails in one of the suites. */
describe('the cases cover every refusal', () => {
  it('names each ShareRefusal at least once', async () => {
    const world = await localWorld()
    try {
      const reasons = new Set((await shareCases(world)).map(([, , expected]) => expected))
      const every: ShareRefusal[] = ['not_a_buyer_file', 'not_a_developer', 'developer_not_confirmed', 'consent_not_found', 'already_shared']
      for (const reason of every) expect(reasons.has(reason), reason).toBe(true)
    } finally {
      await world.close()
    }
  })
})
