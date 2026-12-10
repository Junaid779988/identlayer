/**
 * Record-level gaps closed together: "Raise a report" from the decision and
 * party pages (reportTypesForOfficer, the gates of flagSuspicion and
 * deskFlagSuspicion), and reading a document a party uploaded
 * (partyDocumentForOfficer, deskPartyDocument).
 */
import { sha256Hex, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  deskConsole,
  deskFlagSuspicion,
  deskPartyDocument,
  flagSuspicion,
  partyDocumentForOfficer,
  partyForOfficer,
  reportsForOfficer,
  reportTypesForOfficer,
  submitSourceOfFunds,
  uploadPartyDocument,
  UseCaseError,
  type Ctx,
} from './index'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const REALTY = DEMO_ORGS.realty.id
const FATIMA = 'user-demo-managed-officer'

async function code(call: () => Promise<unknown>): Promise<string> {
  try {
    await call()
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

/** Every event of an organisation, officer-only ones included, read from the bare store. */
async function eventsOf(h: Harness, orgId: string): Promise<EventRecord[]> {
  const caller = { userId: FATIMA, orgId: DESK, role: 'officer' as const, orgType: 'managed_service' as const }
  return (await h.host.store.events.list(caller, orgId)) as EventRecord[]
}

/** A Demo Realty party whose source of funds names an uploaded document, with that document's path and hash. */
async function realtyDocument(h: Harness): Promise<{ partyId: string; path: string; sha256: string }> {
  for (const row of await h.host.store.sourceOfFunds.list(REALTY)) {
    const path = row.documentPaths[0]
    const match = path === undefined ? null : /\/([0-9a-f]{64})\.(pdf|jpg|png)$/.exec(path)
    if (path !== undefined && match?.[1] !== undefined) return { partyId: row.partyId, path, sha256: match[1] }
  }
  throw new Error('The seed has no uploaded document at Demo Realty')
}

/** A document uploaded for the Demo Estates buyer, and named by a source of funds. */
async function estatesDocument(h: Harness): Promise<{ partyId: string; sha256: string }> {
  const agent = h.asUser('user-demo-estates-agent')
  const parties = await h.host.store.parties.list(ESTATES)
  const buyer = parties.find((party) => party.displayName === 'Demo Buyer Estates')
  if (buyer === undefined) throw new Error('No Demo Estates buyer in the seed')
  const stored = await uploadPartyDocument(agent, { partyId: buyer.id, contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4\n% Demo Estates statement. Synthetic.\n') })
  await submitSourceOfFunds(agent, { partyId: buyer.id, dealId: h.seed.deals.estates, sourceType: 'savings', description: 'Demo savings', documents: [{ path: stored.path, sha256: stored.sha256 }] })
  return { partyId: buyer.id, sha256: stored.sha256 }
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
  /* Demo Estates names the managed officer. They assist at Demo Realty without being named. */
  await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: false })
})

describe('raise a report from the decision and party pages', () => {
  it('offers the officer-raised report types to compliance, lets only the named officer raise one, and tells nobody else the form exists', async () => {
    const officer = await reportTypesForOfficer(h.as('officer'))
    expect(officer.canDecide).toBe(true)
    expect(officer.types.map((type) => type.code)).toEqual(['STR', 'SAR'])
    expect((await reportTypesForOfficer(h.as('deputy'))).canDecide).toBe(true)
    /* The owner reads the console and cannot decide. */
    expect((await reportTypesForOfficer(h.as('owner'))).canDecide).toBe(false)
    /* A managed officer who only assists reads and cannot decide; the named one can. */
    expect((await reportTypesForOfficer(h.as('managed-officer', REALTY))).canDecide).toBe(false)
    expect((await reportTypesForOfficer(h.as('managed-officer', ESTATES))).canDecide).toBe(true)
    for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(() => reportTypesForOfficer(h.as(persona))), persona).toMatch(/not_permitted|not_found/)
    }
    expect(await code(() => reportTypesForOfficer(h.asUser('user-demo-estates-agent')))).toBe('not_permitted')
  })

  it('drafts a report about the deal or the party of the page, on the console and through the desk, with the same gates', async () => {
    const partyId = (await realtyDocument(h)).partyId
    const before = (await reportsForOfficer(h.as('officer'))).drafts.length
    await flagSuspicion(h.as('officer'), { reportType: 'STR', dealId: h.seed.deals.palmCourt, reason: 'Demo grounds from the decision page' })
    await flagSuspicion(h.as('officer'), { reportType: 'SAR', partyId, reason: 'Demo grounds from the party page' })
    const drafts = (await reportsForOfficer(h.as('officer'))).drafts
    expect(drafts.length).toBe(before + 2)
    expect(drafts.some((report) => report.type === 'STR' && report.deal?.dealId === h.seed.deals.palmCourt)).toBe(true)

    /* The same gates as the reports list: the owner, a deputy is allowed, an assisting managed officer is refused, and nothing is written. */
    const events = (await eventsOf(h, REALTY)).length
    expect(await code(() => flagSuspicion(h.as('owner'), { reportType: 'STR', dealId: h.seed.deals.palmCourt, reason: 'x' }))).toBe('not_permitted')
    expect(await code(() => flagSuspicion(h.as('agent'), { reportType: 'STR', partyId, reason: 'x' }))).toBe('not_permitted')
    expect(await code(() => deskFlagSuspicion(h.as('managed-officer', REALTY), { reportType: 'STR', partyId, reason: 'x' }))).toBe('not_permitted')
    expect((await eventsOf(h, REALTY)).length).toBe(events)

    /* Through the desk, about the client's own party: the client's draft and the desk's line, never the grounds on the desk. */
    const { partyId: estatesParty } = await estatesDocument(h)
    const raised = await deskFlagSuspicion(h.as('managed-officer', ESTATES), { reportType: 'SAR', partyId: estatesParty, reason: 'Demo grounds about the Estates party' })
    expect((await reportsForOfficer(h.as('managed-officer', ESTATES))).drafts.some((report) => report.id === raised.reportId)).toBe(true)
    const deskEvents = await eventsOf(h, DESK)
    expect(deskEvents.some((event) => event.kind === 'desk.report_raised' && event.officerOnly)).toBe(true)
    expect(JSON.stringify(deskEvents)).not.toContain('Demo grounds about the Estates party')
    /* A party of another organisation is not found, from either side. */
    expect(await code(() => deskFlagSuspicion(h.as('managed-officer', ESTATES), { reportType: 'SAR', partyId, reason: 'x' }))).toBe('not_found')
    expect(await code(() => flagSuspicion(h.as('officer'), { reportType: 'SAR', partyId: estatesParty, reason: 'x' }))).toBe('not_found')
  })
})

describe('reading a document a party uploaded', () => {
  it('lists each document on the party page by its hash, for compliance', async () => {
    const doc = await realtyDocument(h)
    const view = await partyForOfficer(h.as('officer'), { partyId: doc.partyId })
    expect(view.funds.flatMap((row) => row.files)).toContainEqual({ sha256: doc.sha256, type: 'pdf' })
  })

  it('gives the officer the bytes the hash names, and writes the read to the party record first, every time', async () => {
    const doc = await realtyDocument(h)
    const stored = await h.gateways.storage.get(doc.path)
    for (const persona of ['officer', 'deputy', 'owner'] as const) {
      const before = (await eventsOf(h, REALTY)).filter((event) => event.kind === 'document.read').length
      const file = await partyDocumentForOfficer(h.as(persona), { partyId: doc.partyId, sha256: doc.sha256 })
      expect(file.contentType).toBe('application/pdf')
      expect(sha256Hex(file.bytes)).toBe(doc.sha256)
      expect(Buffer.from(file.bytes).equals(Buffer.from(stored ?? new Uint8Array()))).toBe(true)
      expect(file.fileName).toBe(`${doc.sha256.slice(0, 16)}.pdf`)
      const reads = (await eventsOf(h, REALTY)).filter((event) => event.kind === 'document.read')
      expect(reads.length, persona).toBe(before + 1)
      const last = reads[reads.length - 1]
      expect(last).toMatchObject({ subjectType: 'party', subjectId: doc.partyId, officerOnly: true })
    }
    /* An assigned managed officer reads the console of the client, so reads the document too. */
    expect(await code(() => partyDocumentForOfficer(h.as('managed-officer', REALTY), { partyId: doc.partyId, sha256: doc.sha256 }))).toBe('ok')
  })

  it('refuses everyone outside compliance, another organisation and any other path alike, and writes nothing', async () => {
    const doc = await realtyDocument(h)
    const estates = await estatesDocument(h)
    const realtyEvents = (await eventsOf(h, REALTY)).length
    const estatesEvents = (await eventsOf(h, ESTATES)).length
    const input = { partyId: doc.partyId, sha256: doc.sha256 }
    const outsiders: Record<string, Ctx> = {
      agent: h.as('agent'),
      'agent-2': h.as('agent-2'),
      viewer: h.as('viewer'),
      developer: h.as('developer-owner'),
      'platform admin': h.as('platform-admin'),
      'dealer sales': h.as('dealer-sales'),
      'Demo Estates agent': h.asUser('user-demo-estates-agent'),
      'managed officer, no client open': h.as('managed-officer'),
      'desk owner': h.asUser('user-demo-desk-owner'),
    }
    for (const [who, ctx] of Object.entries(outsiders)) expect(await code(() => partyDocumentForOfficer(ctx, input)), who).toMatch(/not_permitted|not_found/)
    /* The link holder of the party whose document it is. */
    const link = h.viaLink({ kind: 'link', orgId: REALTY, partyId: doc.partyId, linkId: 'review', dealId: null })
    expect(await code(() => partyDocumentForOfficer(link, input))).toMatch(/not_permitted|not_found/)

    /* Across organisations: each officer gets the same answer as for a document that does not exist. */
    expect(await code(() => partyDocumentForOfficer(h.as('officer'), estates))).toBe('not_found')
    expect(await code(() => partyDocumentForOfficer(h.as('officer'), { partyId: doc.partyId, sha256: estates.sha256 }))).toBe('not_found')
    expect(await code(() => partyDocumentForOfficer(h.as('managed-officer', ESTATES), input))).toBe('not_found')
    expect(await code(() => partyDocumentForOfficer(h.as('managed-officer', ESTATES), { partyId: estates.partyId, sha256: doc.sha256 }))).toBe('not_found')
    /* A hash that no source names, another party's document under this party, and input that is not a hash. */
    expect(await code(() => partyDocumentForOfficer(h.as('officer'), { partyId: doc.partyId, sha256: 'a'.repeat(64) }))).toBe('not_found')
    const other = (await h.host.store.parties.list(REALTY)).find((party) => party.id !== doc.partyId)
    expect(await code(() => partyDocumentForOfficer(h.as('officer'), { partyId: other?.id ?? 'none', sha256: doc.sha256 }))).toBe('not_found')
    for (const sha256 of ['../../secrets', `${doc.sha256}.pdf`, doc.sha256.toUpperCase(), '']) {
      expect(await code(() => partyDocumentForOfficer(h.as('officer'), { partyId: doc.partyId, sha256 })), sha256).toBe('invalid_input')
    }
    expect((await eventsOf(h, REALTY)).length).toBe(realtyEvents)
    expect((await eventsOf(h, ESTATES)).length).toBe(estatesEvents)
  })

  it('refuses a document whose bytes no longer match its hash, and writes nothing', async () => {
    const doc = await realtyDocument(h)
    await h.gateways.storage.put({ path: doc.path, bytes: new TextEncoder().encode('%PDF-1.4 changed'), contentType: 'application/pdf' })
    const before = (await eventsOf(h, REALTY)).length
    expect(await code(() => partyDocumentForOfficer(h.as('officer'), { partyId: doc.partyId, sha256: doc.sha256 }))).toBe('blocked')
    expect((await eventsOf(h, REALTY)).length).toBe(before)
  })

  it('tells no agent, viewer or link holder that compliance read a document', async () => {
    const doc = await realtyDocument(h)
    await partyDocumentForOfficer(h.as('officer'), { partyId: doc.partyId, sha256: doc.sha256 })
    for (const persona of ['agent', 'agent-2', 'viewer'] as const) {
      const ctx = h.as(persona)
      const events = (await ctx.store.events.list(ctx.caller as never, REALTY)) as EventRecord[]
      expect(events.filter((event) => event.kind === 'document.read'), persona).toEqual([])
    }
  })

  it('through the desk: the client named officer only, written to the client record and the desk record', async () => {
    const estates = await estatesDocument(h)
    const file = await deskPartyDocument(h.as('managed-officer', ESTATES), estates)
    expect(sha256Hex(file.bytes)).toBe(estates.sha256)
    expect((await eventsOf(h, ESTATES)).some((event) => event.kind === 'document.read' && event.officerOnly && event.subjectId === estates.partyId)).toBe(true)
    const deskLines = (await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.document_read')
    expect(deskLines).toHaveLength(1)
    expect(deskLines[0]?.officerOnly).toBe(true)
    expect((await deskConsole(h.as('managed-officer', ESTATES))).activity.some((line) => line.action === 'document_read')).toBe(true)

    /* An officer who only assists, the client's own officer outside the desk, and no client open: refused, nothing written. */
    const doc = await realtyDocument(h)
    const realtyEvents = (await eventsOf(h, REALTY)).length
    const deskEvents = (await eventsOf(h, DESK)).length
    expect(await code(() => deskPartyDocument(h.as('managed-officer', REALTY), { partyId: doc.partyId, sha256: doc.sha256 }))).toBe('not_permitted')
    expect(await code(() => deskPartyDocument(h.as('managed-officer'), estates))).toBe('not_found')
    expect(await code(() => deskPartyDocument(h.as('officer'), { partyId: doc.partyId, sha256: doc.sha256 }))).toMatch(/not_permitted|not_found/)
    expect(await code(() => deskPartyDocument(h.as('managed-officer', ESTATES), { partyId: doc.partyId, sha256: doc.sha256 }))).toBe('not_found')
    expect((await eventsOf(h, REALTY)).length).toBe(realtyEvents)
    expect((await eventsOf(h, DESK)).length).toBe(deskEvents)
  })
})
