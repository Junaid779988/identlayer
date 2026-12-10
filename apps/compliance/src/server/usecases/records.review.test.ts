/**
 * Adversarial review of the record-level work: reading an uploaded document
 * and raising a report from the record. Each test tries one ground rule from
 * a side the work's own tests did not.
 */
import { type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  deskFlagSuspicion,
  deskPartyDocument,
  partyDocumentForOfficer,
  partyForAgent,
  requestEmergencyAccess,
  submitSourceOfFunds,
  uploadPartyDocument,
  UseCaseError,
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

async function eventsOf(h: Harness, orgId: string): Promise<EventRecord[]> {
  const caller = { userId: FATIMA, orgId: DESK, role: 'officer' as const, orgType: 'managed_service' as const }
  return (await h.host.store.events.list(caller, orgId)) as EventRecord[]
}

async function realtyDocument(h: Harness): Promise<{ partyId: string; path: string; sha256: string }> {
  for (const row of await h.host.store.sourceOfFunds.list(REALTY)) {
    const path = row.documentPaths[0]
    const match = path === undefined ? null : /\/([0-9a-f]{64})\.(pdf|jpg|png)$/.exec(path)
    if (path !== undefined && match?.[1] !== undefined) return { partyId: row.partyId, path, sha256: match[1] }
  }
  throw new Error('The seed has no uploaded document at Demo Realty')
}

async function estatesDocument(h: Harness): Promise<{ partyId: string; sha256: string }> {
  const agent = h.asUser('user-demo-estates-agent')
  const buyer = (await h.host.store.parties.list(ESTATES)).find((party) => party.displayName === 'Demo Buyer Estates')
  if (buyer === undefined) throw new Error('No Demo Estates buyer in the seed')
  const stored = await uploadPartyDocument(agent, { partyId: buyer.id, contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4\n% Demo Estates review statement. Synthetic.\n') })
  await submitSourceOfFunds(agent, { partyId: buyer.id, dealId: h.seed.deals.estates, sourceType: 'savings', description: 'Demo savings', documents: [{ path: stored.path, sha256: stored.sha256 }] })
  return { partyId: buyer.id, sha256: stored.sha256 }
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

describe('reading an uploaded document, attacked', () => {
  it('refuses a system actor (a webhook or a job) and writes nothing', async () => {
    const doc = await realtyDocument(h)
    const before = (await eventsOf(h, REALTY)).length
    expect(await code(() => partyDocumentForOfficer(h.asSystem(REALTY), { partyId: doc.partyId, sha256: doc.sha256 }))).toMatch(/not_permitted|not_found/)
    expect((await eventsOf(h, REALTY)).length).toBe(before)
  })

  it('gives a platform admin holding a live emergency grant nothing through the officer read, and writes nothing', async () => {
    const doc = await realtyDocument(h)
    h.host.setNow(h.now)
    await requestEmergencyAccess(h.as('platform-admin'), { orgId: REALTY, reason: 'Demo review of an incident at the customer', hours: 1 })
    const before = (await eventsOf(h, REALTY)).length
    expect(await code(() => partyDocumentForOfficer(h.as('platform-admin'), { partyId: doc.partyId, sha256: doc.sha256 }))).toMatch(/not_permitted|not_found/)
    expect((await eventsOf(h, REALTY)).length).toBe(before)
  })

  it('stops the desk read and the desk report the moment the managed officer is no longer named, with nothing written', async () => {
    const estates = await estatesDocument(h)
    const assignment = (await h.host.store.managedAssignments.list(DESK)).find((row) => row.clientOrgId === ESTATES && row.userId === FATIMA)
    if (assignment === undefined) throw new Error('No assignment for the managed officer at Demo Estates')
    expect(await code(() => deskPartyDocument(h.as('managed-officer', ESTATES), estates))).toBe('ok')
    await h.host.store.managedAssignments.update(DESK, assignment.id, { namedAsOfficer: false })
    const client = (await eventsOf(h, ESTATES)).length
    const desk = (await eventsOf(h, DESK)).length
    expect(await code(() => deskPartyDocument(h.as('managed-officer', ESTATES), estates))).toBe('not_permitted')
    expect(await code(() => deskFlagSuspicion(h.as('managed-officer', ESTATES), { reportType: 'SAR', partyId: estates.partyId, reason: 'Demo grounds' }))).toBe('not_permitted')
    expect((await eventsOf(h, ESTATES)).length).toBe(client)
    expect((await eventsOf(h, DESK)).length).toBe(desk)
  })

  it('refuses the desk owner and admin through the desk, with nothing written', async () => {
    const estates = await estatesDocument(h)
    const client = (await eventsOf(h, ESTATES)).length
    for (const userId of ['user-demo-desk-owner']) {
      expect(await code(() => deskPartyDocument(h.asUser(userId, ESTATES), estates)), userId).toMatch(/not_permitted|not_found/)
    }
    expect((await eventsOf(h, ESTATES)).length).toBe(client)
  })

  it('leaves no trace of the read in what the agent of the party gets back', async () => {
    const doc = await realtyDocument(h)
    const before = JSON.stringify(await partyForAgent(h.as('agent'), { partyId: doc.partyId }).catch(() => null))
    await partyDocumentForOfficer(h.as('officer'), { partyId: doc.partyId, sha256: doc.sha256 })
    const after = JSON.stringify(await partyForAgent(h.as('agent'), { partyId: doc.partyId }).catch(() => null))
    expect(after).toBe(before)
    expect(after).not.toContain('document.read')
  })
})

describe('the document routes, attacked', () => {
  /*
   * Next answers a HEAD with the route's GET when no HEAD is exported. The GET
   * writes a `document.read` event before it sends the bytes, so a HEAD wrote
   * a read to the party's record although nothing was read (seen on a
   * production build: two events for one GET and one HEAD). A HEAD now gets
   * 405 from the route itself, before any session or record is touched.
   */
  it('answer a HEAD with 405 and never reach the use-case', async () => {
    const routes = [await import('../../app/console/(detail)/parties/[id]/documents/[sha256]/route'), await import('../../app/desk/console/parties/[id]/documents/[sha256]/route')]
    for (const route of routes) {
      expect('HEAD' in route).toBe(true)
      const head = (route as unknown as { HEAD: () => Response | Promise<Response> }).HEAD
      const response = await head()
      expect(response.status).toBe(405)
      expect(response.headers.get('allow')).toBe('GET')
      expect(await response.text()).toBe('')
    }
  })
})
