import type { EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { deskServiceTargetFor } from '../../config/desk'
import { seededHarness, TEST_BASE_URL, TEST_CLOCK, type Harness } from '../../test/harness'
import { createMemoryGateways } from '../gateways'
import { createLocalHost } from '../local-host'
import { DEMO_ORGS } from '../personas'
import { seedDemo } from '../seed'
import {
  dealForDecision,
  deskClientService,
  deskConsole,
  deskConsoleClient,
  deskMarkReportFiled,
  deskMarkReportReady,
  deskQueue,
  deskRecordDecision,
  deskAssessPartyRisk,
  deskRecordMatchDecision,
  deskRunScreening,
  deskServiceView,
  openDeskClient,
  queueForOfficer,
  UseCaseError,
} from './index'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const REALTY = DEMO_ORGS.realty.id
const FATIMA = 'user-demo-managed-officer'

async function code(promise: Promise<unknown> | (() => Promise<unknown>)): Promise<string> {
  try {
    await (typeof promise === 'function' ? promise() : promise)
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

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
  /* Demo Estates names the managed officer. Assign them to Demo Realty as well, without naming them. */
  await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: false })
})

describe('opening a client from the desk', () => {
  it('opens a client to its named officer and records it on the desk record, officer-only', async () => {
    expect(await openDeskClient(h.as('managed-officer'), { orgId: ESTATES })).toEqual({ orgId: ESTATES, name: 'Demo Estates' })
    const opened = (await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.console_opened')
    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({ actor: FATIMA, subjectType: 'client', subjectId: ESTATES, officerOnly: true })
    expect((await eventsOf(h, ESTATES)).some((event) => event.kind.startsWith('desk.'))).toBe(false)
  })

  it('refuses a client the officer only assists at, one they are not assigned to, and anyone who is not a desk officer', async () => {
    expect(await code(openDeskClient(h.as('managed-officer'), { orgId: REALTY }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('managed-officer'), { orgId: DEMO_ORGS.developments.id }))).toBe('not_found')
    expect(await code(openDeskClient(h.asUser('user-demo-desk-owner'), { orgId: ESTATES }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('officer'), { orgId: ESTATES }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('managed-officer', ESTATES), { orgId: ESTATES }))).toBe('not_permitted')
    expect(await code(openDeskClient(h.as('managed-officer'), { orgId: '' }))).toBe('invalid_input')
    expect((await eventsOf(h, DESK)).some((event) => event.kind === 'desk.console_opened')).toBe(false)
  })
})

describe('the client console', () => {
  it('shows the named officer the client queue, its service and the banner facts', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    expect(await deskConsoleClient(ctx)).toEqual({ orgId: ESTATES, name: 'Demo Estates', officerName: 'Fatima Demo' })
    const view = await deskConsole(ctx)
    expect(view.client.name).toBe('Demo Estates')
    expect(view.officerApproved).toBe(true)
    expect(view.queue.map((item) => item.id)).toEqual((await queueForOfficer(ctx)).map((item) => item.id))
    expect(view.service.open).toBe(view.queue.length)
    expect(view.service.target).toEqual({ state: 'not_set' })
    expect(view.service.lastActivityAt).not.toBeNull()
  })

  it('stays closed with no client open, to an officer who only assists, and to everyone outside the desk', async () => {
    expect(await code(deskConsole(h.as('managed-officer')))).toBe('not_found')
    expect(await code(deskConsole(h.as('managed-officer', REALTY)))).toBe('not_permitted')
    expect(await code(deskConsoleClient(h.as('managed-officer', REALTY)))).toBe('not_permitted')
    expect(await code(deskConsole(h.asUser('user-demo-desk-owner', ESTATES)))).toBe('not_permitted')
    for (const persona of ['agent', 'viewer', 'owner', 'officer', 'developer-owner', 'platform-admin'] as const) expect(await code(deskConsole(h.as(persona))), persona).not.toBe('ok')
  })
})

describe('work through the desk', () => {
  it('records a decision as the managed officer, in the client record and on the desk record', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const dealId = h.seed.deals.estates
    const done = await deskRecordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason: waiting for the buyer to finish their checks.' })
    expect(done.recorded).toBe(true)

    const decisions = await h.host.store.decisions.list(ESTATES, { subjectId: dealId })
    expect(decisions.at(-1)).toMatchObject({ officerUserId: FATIMA, decision: 'hold' })
    const history = (await dealForDecision(ctx, { dealId })).history
    expect(history[0]?.officer).toEqual({ kind: 'person', name: 'Fatima Demo' })

    const clientEvents = (await eventsOf(h, ESTATES)).filter((event) => event.kind === 'decision.hold_recorded')
    expect(clientEvents.at(-1)).toMatchObject({ actor: FATIMA, subjectId: dealId })
    const deskEvents = (await eventsOf(h, DESK)).filter((event) => event.kind === 'desk.decision_recorded')
    expect(deskEvents).toHaveLength(1)
    expect(deskEvents[0]).toMatchObject({ actor: FATIMA, subjectType: 'client', subjectId: ESTATES, officerOnly: true })

    const activity = (await deskConsole(ctx)).activity
    expect(activity[0]).toMatchObject({ action: 'decision_recorded', officerName: 'Fatima Demo', isYou: true })
  })

  it('marks a report ready and records its filing through the desk, each logged with the officer and the client', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const report = (await queueForOfficer(ctx)).find((item) => item.kind === 'report')
    if (report?.kind !== 'report') throw new Error('The seed should leave a report draft at Demo Estates')
    await deskMarkReportReady(ctx, { reportId: report.reportId })
    await deskMarkReportFiled(ctx, { reportId: report.reportId, goamlReference: 'DEMO-GOAML-REF-1', filedOn: '2026-12-09' })
    const kinds = (await eventsOf(h, DESK)).filter((event) => event.subjectId === ESTATES).map((event) => event.kind)
    expect(kinds).toEqual(expect.arrayContaining(['desk.report_marked_ready', 'desk.report_filed']))
    expect((await deskConsole(ctx)).activity.map((row) => row.action).slice(0, 2)).toEqual(['report_filed', 'report_marked_ready'])
  })

  it('lets an officer who only assists decide nothing, and writes nothing when refused', async () => {
    const ctx = h.as('managed-officer', REALTY)
    const before = (await h.host.store.decisions.list(REALTY)).length
    expect(await code(deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.highRisk, decision: 'decline', reason: 'Demo reason' }))).toBe('not_permitted')
    expect(await code(deskRecordMatchDecision(ctx, { partyId: h.seed.parties.demoHoldings, listEntryReference: 'X', decision: 'false_positive', reason: 'Demo reason' }))).toBe('not_permitted')
    expect(await code(deskMarkReportReady(ctx, { reportId: 'any' }))).toBe('not_permitted')
    expect(await code(deskMarkReportFiled(ctx, { reportId: 'any', goamlReference: 'DEMO-1', filedOn: '2026-12-09' }))).toBe('not_permitted')
    expect((await h.host.store.decisions.list(REALTY)).length).toBe(before)
    expect((await eventsOf(h, DESK)).some((event) => event.subjectId === REALTY)).toBe(false)
  })

  it('still runs the decision rules: a refused decision is not logged on the desk', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    expect(await code(deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.estates, decision: 'proceed', reason: 'Demo reason' }))).toBe('blocked')
    expect((await eventsOf(h, DESK)).some((event) => event.kind === 'desk.decision_recorded')).toBe(false)
  })
})

describe('preparing work through the desk (reused identities)', () => {
  it('screens and assesses a party at a named client, logged on the desk record with the officer and the client', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const party = (await dealForDecision(ctx, { dealId: h.seed.deals.estates })).partyDetail[0]?.partyId
    if (party === undefined) throw new Error('The seed should leave a party on the Demo Estates deal')
    expect(await deskRunScreening(ctx, { partyId: party })).toMatchObject({ screened: true })
    expect((await deskAssessPartyRisk(ctx, { partyId: party, dealId: null, onboardingChannel: 'face_to_face' })).riskAssessment.subjectId).toBe(party)
    const desk = (await eventsOf(h, DESK)).filter((event) => event.subjectId === ESTATES && event.kind.startsWith('desk.'))
    expect(desk.map((event) => event.kind)).toEqual(expect.arrayContaining(['desk.party_screened', 'desk.risk_assessed']))
    expect(desk.every((event) => event.actor === FATIMA && event.officerOnly)).toBe(true)
    expect((await deskConsole(ctx)).activity.slice(0, 2).map((row) => [row.action, row.officerName])).toEqual([
      ['risk_assessed', 'Fatima Demo'],
      ['party_screened', 'Fatima Demo'],
    ])
  })

  it('refuses an officer who only assists, even with the client written into the session by hand, and the desk owner', async () => {
    const party = h.seed.parties.demoHoldings
    const before = (await eventsOf(h, REALTY)).length
    expect(await code(deskRunScreening(h.as('managed-officer', REALTY), { partyId: party }))).toBe('not_permitted')
    expect(await code(deskAssessPartyRisk(h.as('managed-officer', REALTY), { partyId: party, dealId: null, onboardingChannel: 'face_to_face' }))).toBe('not_permitted')
    expect(await code(deskRunScreening(h.asUser('user-demo-desk-owner', ESTATES), { partyId: party }))).toBe('not_permitted')
    expect(await code(deskRunScreening(h.as('managed-officer'), { partyId: party }))).toBe('not_found')
    expect((await eventsOf(h, REALTY)).length).toBe(before)
    expect((await eventsOf(h, DESK)).some((event) => event.subjectId === REALTY)).toBe(false)
  })
})

describe('the cross-client queue and the service view', () => {
  it('lists items only from clients the officer is named for, ordered by deadline', async () => {
    const queue = await deskQueue(h.as('managed-officer'))
    expect(queue.clientsNamed).toBe(1)
    expect(queue.clientsAssisted).toBe(1)
    expect(queue.items.length).toBeGreaterThan(0)
    expect(queue.items.every((row) => row.clientOrgId === ESTATES)).toBe(true)
    const rank = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 } as const
    const ranks = queue.items.map((row) => rank[row.item.deadline.kind])
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  })

  it('gives queue counts for named clients only, and says the target is not set', async () => {
    const rows = await deskServiceView(h.as('managed-officer'))
    expect(rows.map((row) => row.name)).toEqual(['Demo Estates', 'Demo Realty'])
    const [estates, realty] = rows
    expect(estates).toMatchObject({ namedAsOfficer: true, target: { state: 'not_set' } })
    expect(estates?.open).toBeGreaterThan(0)
    expect(realty).toMatchObject({ namedAsOfficer: false, open: null, overdue: null, urgent: null, notConfirmed: null, target: { state: 'not_set' } })
    expect(realty?.lastActivityAt).not.toBeNull()
    expect(await code(deskServiceView(h.asUser('user-demo-desk-owner')))).toBe('not_permitted')
    expect(await code(deskServiceView(h.as('managed-officer', ESTATES)))).toBe('not_permitted')
  })

  it('shows one client service with the desk activity, and nothing for a client not assigned', async () => {
    await openDeskClient(h.as('managed-officer'), { orgId: ESTATES })
    const view = await deskClientService(h.as('managed-officer'), { orgId: ESTATES })
    expect(view.service.name).toBe('Demo Estates')
    expect(view.activity[0]).toMatchObject({ action: 'console_opened', officerName: 'Fatima Demo' })
    expect(await code(deskClientService(h.as('managed-officer'), { orgId: DEMO_ORGS.developments.id }))).toBe('not_found')
  })

  it('reads targets from config: none until the owner sets one, and only sensible numbers', () => {
    expect(deskServiceTargetFor(ESTATES)).toBeNull()
    expect(deskServiceTargetFor(ESTATES, { [ESTATES]: { openItemBusinessDays: 3 } })).toEqual({ openItemBusinessDays: 3 })
    expect(deskServiceTargetFor(ESTATES, { [ESTATES]: null })).toBeNull()
    expect(deskServiceTargetFor('toString', {})).toBeNull()
    expect(() => deskServiceTargetFor(ESTATES, { [ESTATES]: { openItemBusinessDays: 0 } })).toThrow(RangeError)
  })
})

describe('no tipping off', () => {
  it('keeps desk events off the client record and away from people outside compliance', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    await deskRecordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.deals.estates, decision: 'hold', reason: 'Demo reason: waiting.' })
    const agent = h.asUser('user-demo-estates-agent')
    const seen = (await agent.store.events.list(agent.caller as never, ESTATES)) as EventRecord[]
    expect(seen.some((event) => event.kind.startsWith('desk.') || event.kind === 'decision.hold_recorded')).toBe(false)
    expect(await agent.store.events.list(agent.caller as never, DESK)).toEqual([])
  })
})

describe('the desk demo seed', () => {
  it('assigns the managed officer to Demo Realty without naming them, only when asked', async () => {
    const host = await createLocalHost()
    await seedDemo(host, { clock: TEST_CLOCK, gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, deskDemo: true })
    const rows = await host.store.managedAssignments.list(DESK, { userId: FATIMA })
    expect(rows.map((row) => [row.clientOrgId, row.namedAsOfficer]).sort()).toEqual([
      [ESTATES, true],
      [REALTY, false],
    ])
    const plain = await seededHarness()
    expect((await plain.host.store.managedAssignments.list(DESK, { userId: FATIMA })).map((row) => row.clientOrgId)).toEqual([ESTATES])
  })
})
