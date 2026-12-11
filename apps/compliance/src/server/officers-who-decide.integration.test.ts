/**
 * Officers pass, 11 December 2026, on the local store: who counts as the
 * officer follows exactly who may decide now (core decidersOf, ../deciders.ts).
 *
 * Before this pass officersOf (jobs/run.ts) and officerReader (system.ts)
 * counted every named desk officer whether or not the client's accepted
 * officer approval named them, and kept the client's own officers after an
 * accepted approval named the desk officer, while requireNamedOfficer refused
 * both. So reminders went, and drafts were written, as people who could not
 * decide. Here one Demo Realty story holds them together: the decision gate,
 * officersOf (reminders, the webhook's officerExists), the reminders job, the
 * report drafts' writer, consent reads and officerNamed. The same on PGlite:
 * officers-who-decide.postgres.test.ts.
 */
import { type Caller } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../test/harness'
import { watched, type Seen } from '../test/watched-store'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, officersOf, PURGE_OFF, runJob, type JobDeps } from './jobs/run'
import { DEMO_ORGS } from './personas'
import { createSystemPort, type ReportDraftSpec } from './system'
import { recordDecision, UseCaseError, type Ctx } from './usecases'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
const DAY = 24 * 60 * 60 * 1000
const OFFICER = 'user-demo-officer'
const DEPUTY = 'user-demo-deputy'
const FATIMA = 'user-demo-managed-officer'
const OWN_OFFICER: Caller = { userId: OFFICER, orgId: REALTY, role: 'officer', orgType: 'brokerage' }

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

const who = async () => (await officersOf({ store: h.host.store }, REALTY)).map((caller) => `${caller.userId}@${caller.orgId === REALTY ? 'client' : caller.orgId === DESK ? 'desk' : caller.orgId}`)
const decide = (ctx: Ctx) => recordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.creekVista, decision: 'hold', reason: 'Demo reason for the officers pass' })
const deskOfficer = () => h.as('managed-officer', REALTY)

/** The desk names Fatima as Demo Realty's officer (platform team, /admin/desks); nothing else changes. */
async function deskNamesFatima(): Promise<void> {
  for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY })) await h.host.store.managedAssignments.remove(DESK, row.id)
  await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: true })
}

/** The latest officer approval, accepted by the platform, names `userId` (as recordDeskOfficerApproval and reviewOfficerApproval leave it). */
async function acceptedApprovalNames(userId: string): Promise<void> {
  await h.host.store.officerApprovals.append(REALTY, { userId, kind: 'officer', outsourced: userId === FATIMA, moetApprovalReference: 'DEMO-MOET-0293', documentPath: null, approvedAt: h.now.toISOString() })
}

function jobDeps(now: Date): JobDeps {
  h.now = now
  h.host.setNow(now)
  return { store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots(), addressOf: async (userId) => `${userId}@demo.identlayer.invalid` }
}

/** Who gets a reminder for a report due tomorrow, run a day after the seed. */
async function remindedFor(reportWriter: Caller): Promise<string[]> {
  const now = new Date(h.now.getTime() + DAY)
  await h.host.store.reports.insert(reportWriter, REALTY, {
    type: 'STR',
    dealId: h.seed.deals.highRisk,
    partyId: null,
    status: 'draft',
    triggerRuleId: null,
    dueAt: new Date(now.getTime() + DAY).toISOString(),
    holdUntil: null,
    goamlReference: null,
    filedBy: null,
    filedAt: null,
    payload: {},
  })
  const before = (await h.gateways.email.list()).length
  await runJob('reminders', jobDeps(now))
  const sent = (await h.gateways.email.list()).slice(before).filter((email) => email.tag === 'officer_deadline_reminder')
  return [...new Set(sent.map((email) => email.to.split('@')[0] ?? ''))].sort()
}

const spec = (paymentId: string): ReportDraftSpec => ({ type: 'REAR', dealId: h.seed.deals.creekVista, partyId: null, triggerRuleId: 'demo-officers-rule', dueAt: null, paymentIds: [paymentId], payload: { demo: 'Demo officers pass' } })

describe('who counts as the officer follows who may decide now (officers pass)', () => {
  it('a named desk officer without the accepted approval does not count anywhere, and may not decide', async () => {
    await deskNamesFatima()
    expect(await who()).toEqual([`${OFFICER}@client`, `${DEPUTY}@client`])
    expect(await code(decide(deskOfficer()))).toBe('not_permitted')
    expect(await remindedFor(OWN_OFFICER)).toEqual([DEPUTY, OFFICER].sort())
    const seen: Seen[] = []
    await createSystemPort(watched(h.host.store, seen)).syncReportDrafts(REALTY, [spec('demo-officers-payment-1')], h.now)
    expect(new Set(seen.filter((item) => item.method.startsWith('reports.')).map((item) => item.caller.userId))).toEqual(new Set([OFFICER]))
  })

  it('moves to the desk officer when the accepted approval names her: the client\'s officer stops getting reminders and stops counting; the deputy still decides', async () => {
    await deskNamesFatima()
    await acceptedApprovalNames(FATIMA)
    expect(await who()).toEqual([`${FATIMA}@desk`, `${DEPUTY}@client`])

    /* The decision gate agrees with the set. */
    expect(await code(decide(h.as('officer')))).toBe('not_permitted')
    expect(await code(decide(h.as('deputy')))).toBe('ok')
    expect(await code(decide(deskOfficer()))).toBe('ok')

    /* Reminders: the desk officer (at the desk's queue) and the deputy, never the client's former officer. */
    const desk: Caller = { userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }
    expect(await remindedFor(desk)).toEqual([DEPUTY, FATIMA].sort())

    /* Drafts, consent and shares are read and written as the desk officer, the first who may decide. */
    const seen: Seen[] = []
    const system = createSystemPort(watched(h.host.store, seen))
    await system.syncReportDrafts(REALTY, [spec('demo-officers-payment-2')], h.now)
    await system.consentRecorded(REALTY, h.seed.parties.creekVistaBuyer, 'checks')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((item) => item.caller.userId === FATIMA && item.caller.orgId === DESK && item.caller.orgType === 'managed_service')).toBe(true)
    expect(await system.officerNamed(REALTY)).toBe(true)
  })

  it('with the desk officer approved and no longer named on the desk, only the deputy counts and decides (question 282)', async () => {
    await deskNamesFatima()
    await acceptedApprovalNames(FATIMA)
    for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY })) await h.host.store.managedAssignments.remove(DESK, row.id)
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: false })
    expect(await who()).toEqual([`${DEPUTY}@client`])
    expect(await code(decide(deskOfficer()))).toBe('not_permitted')
    expect(await code(decide(h.as('deputy')))).toBe('ok')
  })

  it('counts nobody while a newer upload waits for its check (question 283): no reminders, no drafts, consent reads as not given', async () => {
    await h.host.store.officerApprovals.append(REALTY, { userId: OFFICER, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-0294', documentPath: 'officer-approvals/demo.pdf', approvedAt: null })
    expect(await who()).toEqual([])
    expect(await code(decide(h.as('officer')))).toBe('blocked')
    expect(await code(decide(h.as('deputy')))).toBe('blocked')
    expect(await remindedFor(OWN_OFFICER)).toEqual([])
    const seen: Seen[] = []
    const system = createSystemPort(watched(h.host.store, seen))
    const notCreated = async () => (await h.host.store.events.list(OWN_OFFICER, REALTY, { kind: 'report.draft_not_created' })).length
    const before = await notCreated()
    await system.syncReportDrafts(REALTY, [spec('demo-officers-payment-3')], h.now)
    expect(await notCreated()).toBe(before + 1)
    expect(await system.consentRecorded(REALTY, h.seed.parties.creekVistaBuyer, 'checks')).toBe(false)
    expect(await system.officerNamed(REALTY)).toBe(false)
    expect(seen).toEqual([])
  })
})
