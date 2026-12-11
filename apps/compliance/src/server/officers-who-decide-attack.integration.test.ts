/**
 * Review of the officers pass, 11 December 2026: attacks on who counts as an
 * organisation's officer (core decidersOf through ./deciders.ts) on the local
 * store. Each case is one way a person who may not decide could still count,
 * be reminded or be read as.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { officersOf } from './jobs/run'
import { DEMO_ORGS } from './personas'
import { recordDecision, UseCaseError } from './usecases'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

const ids = async (orgId: string) => (await officersOf({ store: h.host.store }, orgId)).map((caller) => `${caller.userId}@${caller.orgId}`)

async function deskNames(clientOrgId: string, userId: string): Promise<void> {
  for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId })) await h.host.store.managedAssignments.remove(DESK, row.id)
  await h.host.store.managedAssignments.insert(DESK, { clientOrgId, userId, namedAsOfficer: true })
}

async function acceptedApprovalNames(orgId: string, userId: string): Promise<void> {
  await h.host.store.officerApprovals.append(orgId, { userId, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-0293', documentPath: null, approvedAt: h.now.toISOString() })
}

describe('who counts as the officer: attacks (review of the officers pass)', () => {
  it('a desk officer approved for one client (Demo Estates) does not count for another client the desk also names her for', async () => {
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: true })
    expect(await ids(ESTATES)).toEqual([`${FATIMA}@${DESK}`])
    expect(await ids(REALTY)).not.toContain(`${FATIMA}@${DESK}`)
    expect(await code(recordDecision(h.as('managed-officer', REALTY), { subjectType: 'deal', subjectId: h.seed.deals.creekVista, decision: 'hold', reason: 'Demo reason for the review' }))).toBe('not_permitted')
  })

  it('a named and approved desk officer whom the desk makes a deputy stops counting and may not decide', async () => {
    await deskNames(REALTY, FATIMA)
    await acceptedApprovalNames(REALTY, FATIMA)
    for (const row of await h.host.store.memberships.list(DESK, { userId: FATIMA })) await h.host.store.memberships.update(DESK, row.id, { role: 'deputy_officer' })
    expect(await ids(REALTY)).not.toContain(`${FATIMA}@${DESK}`)
    const ctx = { ...h.as('managed-officer', REALTY) }
    if (ctx.caller.kind === 'user') ctx.caller = { ...ctx.caller, role: 'deputy_officer' }
    expect(await code(recordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.creekVista, decision: 'hold', reason: 'Demo reason for the review' }))).toBe('not_permitted')
  })
})
