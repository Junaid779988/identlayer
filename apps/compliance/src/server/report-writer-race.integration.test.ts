/**
 * Calls pass, 11 December 2026, on the local store. syncReportDrafts
 * (../system.ts) used to pick its officer (officerReader) before its
 * transaction opened. A transaction that removed that officer and ended in
 * between left the drafts to be written as someone who was no longer the
 * officer (CLAUDE.md rule 1, a named officer decides; question 97). The pick
 * is now inside account.atomically, so it reads what every earlier
 * transaction left: with no officer, `report.draft_not_created` and no draft.
 *
 * The local store's transaction makes a second transaction wait for the
 * first (localStoreAtomically in packages/core), which is what lets this test
 * hold the removal open while syncReportDrafts starts. Shown to fail with the
 * pick moved back before the transaction.
 */
import { type Caller, type EventRecord, type ReportRow } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { DEMO_ORGS } from './personas'
import { type ReportDraftSpec } from './system'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
const OWNER: Caller = { userId: 'user-demo-owner', orgId: REALTY, role: 'owner', orgType: 'brokerage' }

let h: Harness
let dealId: string

beforeEach(async () => {
  h = await seededHarness()
  dealId = h.seed.deals.creekVista
})

const spec = (paymentIds: string[]): ReportDraftSpec => ({
  type: 'REAR',
  dealId,
  partyId: null,
  triggerRuleId: 'demo-calls-race-rule',
  dueAt: null,
  paymentIds,
  payload: { demo: 'Demo calls pass race' },
})

const covering = async (paymentId: string): Promise<ReportRow[]> =>
  (await h.host.store.reports.list(OWNER, REALTY, { type: 'REAR' })).filter((report) => (report.payload['paymentIds'] as unknown[] | undefined)?.includes(paymentId) === true)
const eventsOf = async (kind: string): Promise<EventRecord[]> => (await h.host.store.events.list(OWNER, REALTY, { kind })) as EventRecord[]
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Leaves the brokerage's own officer as its only officer: no deputy, no named desk officer. */
async function officerOnly(): Promise<string> {
  for (const row of await h.host.store.memberships.list(REALTY)) {
    if (row.role === 'deputy_officer') await h.host.store.memberships.remove(REALTY, row.id)
  }
  for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY })) await h.host.store.managedAssignments.remove(DESK, row.id)
  const officer = (await h.host.store.memberships.list(REALTY)).find((row) => row.role === 'officer')
  if (officer === undefined) throw new Error('The seed has no officer at the brokerage')
  return officer.id
}

describe('report drafts pick their officer inside the transaction (calls pass)', () => {
  it('an officer removed by a transaction still open when the drafts start writes nothing', async () => {
    const officerRow = await officerOnly()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    /* The removal holds the store's transaction; it removes the officer only once the drafts have started. */
    const removal = h.system.atomically(async () => {
      await gate
      await h.host.store.memberships.remove(REALTY, officerRow)
    })
    await pause(10)
    const notCreated = (await eventsOf('report.draft_not_created')).length
    const drafts = h.system.syncReportDrafts(REALTY, [spec(['demo-calls-race-payment-1'])], h.now)
    /* Long enough for anything syncReportDrafts reads before its own transaction to be read. */
    await pause(50)
    release()
    await Promise.all([removal, drafts])

    expect(await covering('demo-calls-race-payment-1')).toEqual([])
    const events = await eventsOf('report.draft_not_created')
    expect(events).toHaveLength(notCreated + 1)
    expect(events.at(-1)).toMatchObject({ actor: 'system:triggers', officerOnly: true, subjectId: dealId })
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  })

  it('with the officer still named when the earlier transaction ends, the draft is written as before', async () => {
    await officerOnly()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const other = h.system.atomically(async () => {
      await gate
    })
    await pause(10)
    const drafts = h.system.syncReportDrafts(REALTY, [spec(['demo-calls-race-payment-2'])], h.now)
    await pause(50)
    release()
    await Promise.all([other, drafts])
    expect(await covering('demo-calls-race-payment-2')).toHaveLength(1)
  })
})
