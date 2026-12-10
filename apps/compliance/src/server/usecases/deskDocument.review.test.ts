import type { EventRecord } from '@identlayer/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { deskPartyDocument, partyDocumentForOfficer, partyForAgent } from './index'

/*
 * Review of the coverage pass: the desk demo seed gives the Demo Estates
 * buyer an uploaded statement, which the named managed officer reads through
 * the desk. The people of Demo Estates outside compliance never learn that it
 * was read, and nobody but compliance gets it, whatever route they ask by.
 */

const ESTATES = DEMO_ORGS.estates.id
const DESK = DEMO_ORGS.desk.id
let h: Harness
let partyId: string
let sha256: string

const events = async (orgId: string): Promise<EventRecord[]> =>
  (await h.host.store.events.list({ userId: 'user-demo-managed-officer', orgId: DESK, role: 'officer', orgType: 'managed_service' }, orgId)) as EventRecord[]

beforeAll(async () => {
  process.env['IDENTLAYER_SEED_DESK_DEMO'] = '1'
  try {
    h = await seededHarness()
  } finally {
    delete process.env['IDENTLAYER_SEED_DESK_DEMO']
  }
  const funds = (await h.host.store.sourceOfFunds.list(ESTATES)).find((row) => row.documentPaths.length > 0)
  const match = /\/([0-9a-f]{64})\.pdf$/.exec(funds?.documentPaths[0] ?? '')
  if (funds === undefined || match === null) throw new Error('The desk demo seed has no uploaded document at Demo Estates')
  partyId = funds.partyId
  sha256 = match[1] ?? ''
})

afterAll(() => {
  delete process.env['IDENTLAYER_SEED_DESK_DEMO']
})

describe('the desk read of a document a Demo Estates buyer uploaded', () => {
  it('is read by the named managed officer, and the Demo Estates agent sees the same before and after', async () => {
    const agent = h.asUser('user-demo-estates-agent')
    const viewBefore = await partyForAgent(agent, { partyId })
    const agentEventsBefore = await agent.store.events.list(agent.caller as never, ESTATES)
    const reads = (await events(ESTATES)).filter((event) => event.kind === 'document.read').length
    const desk = (await events(DESK)).filter((event) => event.kind === 'desk.document_read').length

    const document = await deskPartyDocument(h.as('managed-officer', ESTATES), { partyId, sha256 })
    expect(document.bytes.byteLength).toBeGreaterThan(0)
    expect((await events(ESTATES)).filter((event) => event.kind === 'document.read')).toHaveLength(reads + 1)
    expect((await events(DESK)).filter((event) => event.kind === 'desk.document_read')).toHaveLength(desk + 1)

    expect(await partyForAgent(agent, { partyId })).toEqual(viewBefore)
    expect(await agent.store.events.list(agent.caller as never, ESTATES)).toEqual(agentEventsBefore)
    expect(JSON.stringify(await agent.store.events.list(agent.caller as never, ESTATES))).not.toMatch(/document\.read|desk\./)
  })

  it('gives the document to nobody outside the client compliance, by either route, and writes nothing', async () => {
    const before = [(await events(ESTATES)).length, (await events(DESK)).length]
    const agent = h.asUser('user-demo-estates-agent')
    await expect(partyDocumentForOfficer(agent, { partyId, sha256 })).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
    await expect(deskPartyDocument(agent, { partyId, sha256 })).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
    for (const persona of ['agent', 'officer', 'owner', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      await expect(partyDocumentForOfficer(h.as(persona), { partyId, sha256 }), persona).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
      await expect(deskPartyDocument(h.as(persona), { partyId, sha256 }), persona).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
    }
    /* The managed officer with Demo Realty open, where they only assist: nothing of Demo Estates. */
    await expect(deskPartyDocument(h.as('managed-officer', DEMO_ORGS.realty.id), { partyId, sha256 })).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
    expect([(await events(ESTATES)).length, (await events(DESK)).length]).toEqual(before)
  })
})
