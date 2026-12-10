/**
 * Desk work that puts files in storage (robustness pass, 10 December 2026):
 * the buyer file and the inspection export through the desk. Before, the
 * files were stored before the desk's line was written, so a refused line
 * rolled back the rows and left the files, named by their hash, with no row.
 * Now the files are held until the desk's line is written
 * (holdStorageWrites in gateways/storage.ts, throughDeskHoldingFiles in
 * usecases/deskConsole.ts): a refused line stores nothing, and asking again
 * stores each file once with its row.
 */
import { type EventRecord, type Store } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { holdStorageWrites } from './gateways/storage'
import { DEMO_ORGS } from './personas'
import { deskExportInspectionPack, deskIssueBuyerFile, deskRecordDecision, deskSavePolicyVersion, deskVerifySourceOfFunds, inspectionPackForOfficer, type Ctx } from './usecases'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const FATIMA = 'user-demo-managed-officer'
const PERIOD = { from: '2026-11-01', to: '2026-12-09' }

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

const paths = () => (h.gateways.storage as unknown as { paths(): string[] }).paths().sort()
const inEstates = () => h.as('managed-officer', ESTATES)

/** The managed officer in the Demo Estates console, with every line on the desk's own record refused. */
function deskLineRefused(ctx: Ctx): Ctx {
  const store: Store = {
    ...ctx.store,
    events: {
      ...ctx.store.events,
      append: async (orgId, event) => (orgId === DESK ? Promise.reject(new Error('Demo fault on the desk line')) : ctx.store.events.append(orgId, event)),
    },
  }
  return { ...ctx, store }
}

async function eventsOf(orgId: string): Promise<EventRecord[]> {
  return (await h.host.store.events.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, orgId)) as EventRecord[]
}

describe('the desk stores a file only once its line is written', () => {
  it('exports no inspection pack file when the desk line is refused, and stores it once with its row when asked again', async () => {
    const before = { paths: paths(), files: (await h.host.store.files.list(ESTATES)).length, estates: (await eventsOf(ESTATES)).length, desk: (await eventsOf(DESK)).length }
    await expect(deskExportInspectionPack(deskLineRefused(inEstates()), { ...PERIOD, scope: 'all' })).rejects.toThrow('Demo fault on the desk line')
    expect(paths()).toEqual(before.paths)
    expect({ files: (await h.host.store.files.list(ESTATES)).length, estates: (await eventsOf(ESTATES)).length, desk: (await eventsOf(DESK)).length }).toEqual({
      files: before.files,
      estates: before.estates,
      desk: before.desk,
    })

    const exported = await deskExportInspectionPack(inEstates(), { ...PERIOD, scope: 'all' })
    const added = paths().filter((path) => !before.paths.includes(path))
    expect(added.some((path) => path.startsWith(`inspection/${ESTATES}/${exported.rootHash}/`))).toBe(true)
    expect(added.some((path) => path.startsWith(`inspection-zips/${ESTATES}/`))).toBe(true)
    /* Every stored file belongs to a row: the pack's folder or its ZIP's. */
    const rows = (await h.host.store.files.list(ESTATES)).map((row) => row.storagePath)
    expect(added.every((path) => rows.some((folder) => path.startsWith(`${folder}/`)))).toBe(true)
    expect((await inspectionPackForOfficer(inEstates(), { packId: exported.packId })).intact).toBe(true)
  })

  it('issues no buyer file or PDF when the desk line is refused, and stores them once with their rows when asked again', async () => {
    /* The desk demo seed: the Demo Estates buyer has taken their steps and been screened, so the named managed officer can clear the deal. */
    h = await seededHarness({ deskDemo: true })
    const deal = h.seed.deals.estates
    const buyer = (await h.host.store.dealParties.list(ESTATES, { dealId: deal, side: 'buyer' }))[0]?.partyId ?? ''
    for (const funds of await h.host.store.sourceOfFunds.list(ESTATES, { partyId: buyer })) await deskVerifySourceOfFunds(inEstates(), { sourceOfFundsId: funds.id, note: 'Demo note: checked against the statement.' })
    await deskRecordDecision(inEstates(), { subjectType: 'deal', subjectId: deal, decision: 'proceed', reason: 'Demo reason to proceed' })
    const before = { paths: paths(), files: (await h.host.store.files.list(ESTATES)).length }

    await expect(deskIssueBuyerFile(deskLineRefused(inEstates()), { dealId: deal, partyId: buyer })).rejects.toThrow('Demo fault on the desk line')
    expect(paths()).toEqual(before.paths)
    expect((await h.host.store.files.list(ESTATES)).length).toBe(before.files)
    expect((await eventsOf(ESTATES)).filter((event) => event.kind === 'file.issued')).toHaveLength(0)

    const issued = await deskIssueBuyerFile(inEstates(), { dealId: deal, partyId: buyer })
    const added = paths().filter((path) => !before.paths.includes(path))
    const rows = (await h.host.store.files.list(ESTATES)).filter((row) => row.id === issued.file.id || row.id === issued.pdf.fileId)
    expect(rows).toHaveLength(2)
    expect(added.length).toBeGreaterThan(0)
    expect(added.every((path) => rows.some((row) => path.startsWith(`${row.storagePath}/`)))).toBe(true)
    expect((await eventsOf(DESK)).filter((event) => event.kind === 'desk.buyer_file_issued')).toHaveLength(1)
  })

  it('stores no policy PDF when the desk line is refused, and stores it once with its version when asked again', async () => {
    /* Review of the robustness pass: the policy save through the desk also puts a file (the uploaded PDF, named by its hash) before the desk line. */
    const pdf = new TextEncoder().encode('%PDF-1.4\n% Demo policy for the held files test\n%%EOF\n')
    const form = { topicId: 'sanctions' as const, title: 'Demo sanctions policy', ownerUserId: 'user-demo-estates-owner', reviewDue: '2027-12-01', document: { contentType: 'application/pdf' as const, bytes: pdf }, basedOnVersionId: null }
    const before = { paths: paths(), estates: (await eventsOf(ESTATES)).length, desk: (await eventsOf(DESK)).length }
    await expect(deskSavePolicyVersion(deskLineRefused(inEstates()), form)).rejects.toThrow('Demo fault on the desk line')
    expect(paths()).toEqual(before.paths)
    expect({ estates: (await eventsOf(ESTATES)).length, desk: (await eventsOf(DESK)).length }).toEqual({ estates: before.estates, desk: before.desk })

    expect(await deskSavePolicyVersion(inEstates(), form)).toMatchObject({ version: 1 })
    const added = paths().filter((path) => !before.paths.includes(path))
    expect(added).toHaveLength(1)
    expect(added[0]?.startsWith(`programme/${ESTATES}/policies/`)).toBe(true)
  })
})

describe('held storage', () => {
  it('holds writes until flushed, reads them back meanwhile, and writes nothing if never flushed', async () => {
    const real = h.gateways.storage
    const before = paths()
    const held = holdStorageWrites(real)
    const stored = await held.storage.put({ path: 'files/demo-held/a.json', bytes: new TextEncoder().encode('{"demo":true}'), contentType: 'application/json' })
    expect(stored).toMatchObject({ path: 'files/demo-held/a.json', size: 13 })
    expect(await held.storage.get('files/demo-held/a.json')).toEqual(new TextEncoder().encode('{"demo":true}'))
    expect(await real.get('files/demo-held/a.json')).toBeNull()
    expect(paths()).toEqual(before)
    await held.flush()
    expect(await real.get('files/demo-held/a.json')).toEqual(new TextEncoder().encode('{"demo":true}'))
    expect(held.held()).toEqual([])
    await expect(held.storage.put({ path: '../escape', bytes: new Uint8Array([1]) })).rejects.toThrow()
  })
})
