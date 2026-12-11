/**
 * Writer pass, 11 December 2026, on the local store. The system's report
 * drafts (SystemPort.syncReportDrafts), a link holder's consent
 * (consentRecorded) and withdrawn shares (sharesTo) are read and written as
 * an officer only: since the officers pass, someone who may decide for the
 * organisation now (core decidersOf: the officer the accepted approval names,
 * at the brokerage or as the named desk officer, then the deputies;
 * officerReader in ../system.ts, the set officersOf in jobs/run.ts finds;
 * officers-who-decide.integration.test.ts). Never the owner. Before, a reportWriter fell back to the owner
 * before a named desk officer and read only the first desk assignment, so
 * `report.draft_not_created` could never fire in an organisation with an
 * owner, and a new payment put a ready report back to draft as the owner
 * (CLAUDE.md rule 1; question 97). The same on PGlite and a Postgres server:
 * report-writer.postgres.test.ts.
 */
import { type Caller, type EventRecord, type ReportRow } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { watched, type Seen } from '../test/watched-store'
import { officersOf } from './jobs/run'
import { DEMO_ORGS } from './personas'
import { createSystemPort, type ReportDraftSpec, type SystemPort } from './system'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'
const FORMER = 'user-demo-desk-former'
const OWNER: Caller = { userId: 'user-demo-owner', orgId: REALTY, role: 'owner', orgType: 'brokerage' }
const OFFICER: Caller = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer', orgType: 'brokerage' }

let h: Harness
let seen: Seen[]
let system: SystemPort
let dealId: string

beforeEach(async () => {
  h = await seededHarness()
  seen = []
  system = createSystemPort(watched(h.host.store, seen))
  dealId = h.seed.deals.creekVista
})

const spec = (paymentIds: string[]): ReportDraftSpec => ({
  type: 'REAR',
  dealId,
  partyId: null,
  triggerRuleId: 'demo-writer-rule',
  dueAt: null,
  paymentIds,
  payload: { demo: 'Demo writer pass' },
})

/** The REAR reports on the deal, read by the test as the brokerage owner (the test's read, not the app's). */
const rears = async (): Promise<ReportRow[]> => (await h.host.store.reports.list(OWNER, REALTY, { type: 'REAR' })).filter((report) => report.dealId === dealId)
const eventsOf = async (kind: string): Promise<EventRecord[]> => ((await h.host.store.events.list(OWNER, REALTY, { kind })) as EventRecord[])
const reportCallers = () => seen.filter((item) => item.method.startsWith('reports.')).map((item) => item.caller)

async function withoutOwnOfficers(): Promise<void> {
  for (const row of await h.host.store.memberships.list(REALTY)) {
    if (row.role === 'officer' || row.role === 'deputy_officer') await h.host.store.memberships.remove(REALTY, row.id)
  }
}

/** An accepted officer approval naming `userId`, as the platform's check leaves it (officers pass: only the person the accepted approval names counts as the officer). */
async function approvalNames(userId: string): Promise<void> {
  await h.host.store.officerApprovals.append(REALTY, { userId, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-WRITER', documentPath: null, approvedAt: h.now.toISOString() })
}

async function withoutDeskAssignments(): Promise<void> {
  for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY })) await h.host.store.managedAssignments.remove(DESK, row.id)
}

describe('report drafts are written as an officer, never the owner (writer pass)', () => {
  it('writes a draft as the officer when there is one', async () => {
    await system.syncReportDrafts(REALTY, [spec(['demo-writer-payment-1'])], h.now)
    /* A new draft, or the deal's open REAR updated: either way it covers the payment and reads draft. */
    expect((await rears()).find((report) => (report.payload['paymentIds'] as unknown[] | undefined)?.includes('demo-writer-payment-1') === true)?.status).toBe('draft')
    expect(reportCallers().length).toBeGreaterThan(0)
    expect(reportCallers().every((caller) => caller.userId === OFFICER.userId && caller.role === 'officer')).toBe(true)
  })

  it('with only an owner, writes no draft and records report.draft_not_created; the owner is never the store caller', async () => {
    await withoutOwnOfficers()
    await withoutDeskAssignments()
    expect(await officersOf({ store: h.host.store }, REALTY)).toEqual([])
    const before = await rears()
    const notCreated = (await eventsOf('report.draft_not_created')).length
    await system.syncReportDrafts(REALTY, [spec(['demo-writer-payment-2'])], h.now)
    expect(await rears()).toEqual(before)
    const events = await eventsOf('report.draft_not_created')
    expect(events).toHaveLength(notCreated + 1)
    expect(events.at(-1)).toMatchObject({ actor: 'system:triggers', officerOnly: true, subjectType: 'report', subjectId: dealId })
    expect(seen.filter((item) => item.method.startsWith('reports.'))).toEqual([])
    expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  })

  it('does not put a ready report back to draft as the owner once the officers are gone', async () => {
    await system.syncReportDrafts(REALTY, [spec(['demo-writer-payment-3'])], h.now)
    const [draft] = (await rears()).filter((report) => report.status === 'draft' && Array.isArray(report.payload['paymentIds']) && (report.payload['paymentIds'] as unknown[]).includes('demo-writer-payment-3'))
    if (draft === undefined) throw new Error('no draft')
    await h.host.store.reports.update(OFFICER, REALTY, draft.id, { status: 'ready' })
    await withoutOwnOfficers()
    await withoutDeskAssignments()
    seen.length = 0
    await system.syncReportDrafts(REALTY, [spec(['demo-writer-payment-3', 'demo-writer-payment-4'])], h.now)
    expect((await h.host.store.reports.get(OWNER, REALTY, draft.id))?.status).toBe('ready')
    expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
    expect((await eventsOf('report.draft_not_created')).at(-1)?.subjectId).toBe(dealId)
  })

  it('writes as a named desk officer the accepted approval names, never the owner, when the client has no officer of its own', async () => {
    await withoutOwnOfficers()
    await withoutDeskAssignments()
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: true })
    await approvalNames(FATIMA)
    await system.syncReportDrafts(REALTY, [spec(['demo-writer-payment-5'])], h.now)
    expect(reportCallers().length).toBeGreaterThan(0)
    expect(reportCallers().every((caller) => caller.userId === FATIMA && caller.orgId === DESK && caller.orgType === 'managed_service')).toBe(true)
    expect((await rears()).some((report) => (report.payload['paymentIds'] as unknown[] | undefined)?.includes('demo-writer-payment-5') === true)).toBe(true)
  })

  it('takes the second named desk assignment when the first no longer holds an officer role at the desk, as officersOf does', async () => {
    await withoutOwnOfficers()
    await withoutDeskAssignments()
    await h.host.store.memberships.insert(DESK, { userId: FORMER, role: 'agent', mfaRequired: false })
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FORMER, namedAsOfficer: true })
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: true })
    await approvalNames(FATIMA)
    expect((await officersOf({ store: h.host.store }, REALTY)).map((caller) => caller.userId)).toEqual([FATIMA])
    const notCreated = (await eventsOf('report.draft_not_created')).length
    await system.syncReportDrafts(REALTY, [spec(['demo-writer-payment-6'])], h.now)
    expect((await eventsOf('report.draft_not_created')).length).toBe(notCreated)
    expect(new Set(reportCallers().map((caller) => caller.userId))).toEqual(new Set([FATIMA]))
  })
})

describe('consent and withdrawn shares are read as an officer, never the owner (writer pass)', () => {
  it('reads a consent as the officer, and as nobody when there is no officer', async () => {
    const partyId = h.seed.parties.creekVistaBuyer
    await system.consentRecorded(REALTY, partyId, 'checks')
    expect(seen.filter((item) => item.method === 'events.list').map((item) => item.caller.userId)).toEqual([OFFICER.userId])
    await withoutOwnOfficers()
    await withoutDeskAssignments()
    seen.length = 0
    expect(await system.consentRecorded(REALTY, partyId, 'checks')).toBe(false)
    expect(seen).toEqual([])
  })

  it('reads withdrawn shares as an officer, never the owner', async () => {
    for (const org of await h.host.store.organisations.list({ type: 'developer' })) await system.sharesTo(org.id)
    expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
    await withoutOwnOfficers()
    await withoutDeskAssignments()
    seen.length = 0
    for (const org of await h.host.store.organisations.list({ type: 'developer' })) {
      expect((await system.sharesTo(org.id)).some((item) => item.fromOrg.id === REALTY)).toBe(false)
    }
    expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
  })
})
