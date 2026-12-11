import type { Caller, EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { callerOf, seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import { addDeskOfficer, assignDeskOfficer, clientsForDesk, createOrganisationForPlatform, desksForPlatform, openDeskClient, UseCaseError } from './index'

const DESK: string = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const REALTY = DEMO_ORGS.realty.id
const PLATFORM = DEMO_ORGS.platform.id
const FATIMA = 'user-demo-managed-officer'
const REASON = 'Demo reason: cover while the named officer is away'

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

const deskCaller = (userId: string, role: 'officer' | 'deputy_officer', orgId = DESK): Caller => ({ userId, orgId, role, orgType: 'managed_service' })
const asDesk = (userId: string, role: 'officer' | 'deputy_officer' = 'officer', orgId = DESK) => buildUserCtx(h.base(), deskCaller(userId, role, orgId))
const eventsAs = async (caller: Caller, orgId: string) => (await h.host.store.events.list(caller, orgId)) as EventRecord[]
const deskEvents = (events: EventRecord[]) => events.filter((event) => event.kind.startsWith('desk.assignment'))

async function newDeskOfficer(role: 'officer' | 'deputy_officer' = 'officer', managedOrgId = DESK, email = 'demo.desk.two@example.test') {
  const { userId } = await addDeskOfficer(h.as('platform-admin'), { managedOrgId, name: 'Demo Desk Officer Two', email, role })
  return userId
}

describe('creating organisations from the admin', () => {
  it('creates a managed service desk with its first owner, logged on the platform record', async () => {
    const { orgId } = await createOrganisationForPlatform(h.as('platform-admin'), { type: 'managed_service', name: 'Demo Second Desk', ownerName: 'Demo Desk Owner', ownerEmail: 'demo.desk.owner@example.test' })
    const org = await h.host.store.organisations.get(orgId)
    expect(org).toMatchObject({ type: 'managed_service', name: 'Demo Second Desk' })
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    const platformEvents = await eventsAs(callerOf('user-demo-platform-admin'), PLATFORM)
    expect(platformEvents.some((event) => event.kind === 'platform.organisation_created' && event.actor === 'user-demo-platform-admin')).toBe(true)
    expect((await desksForPlatform(h.as('platform-admin'))).desks.map((desk) => desk.name)).toContain('Demo Second Desk')
  })

  it('creates a developer organisation, and refuses anyone outside the platform team', async () => {
    const { orgId } = await createOrganisationForPlatform(h.as('platform-admin'), { type: 'developer', name: 'Demo Towers', ownerName: 'Demo Towers Owner', ownerEmail: 'demo.towers@example.test' })
    expect((await h.host.store.organisations.get(orgId))?.type).toBe('developer')
    expect(await code(() => createOrganisationForPlatform(h.as('owner'), { type: 'developer', name: 'Demo Other', ownerName: 'Demo Other Owner', ownerEmail: 'demo.other@example.test' }))).toBe('not_permitted')
    expect(await code(() => desksForPlatform(h.as('managed-officer')))).toBe('not_permitted')
  })
})

describe('assigning desk officers to clients', () => {
  it('keeps one named officer per client: a second one is a conflict until the first is ended', async () => {
    const two = await newDeskOfficer()
    expect(await code(() => assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: two, assignment: 'named', reason: REASON }))).toBe('conflict')
    expect(await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: FATIMA, assignment: 'none', reason: REASON })).toMatchObject({ outcome: 'recorded' })
    expect(await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: two, assignment: 'named', reason: REASON })).toMatchObject({ outcome: 'recorded' })
    expect(await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: two, assignment: 'named', reason: REASON })).toMatchObject({ outcome: 'unchanged' })
    const view = await desksForPlatform(h.as('platform-admin'))
    expect(view.clients.find((client) => client.orgId === ESTATES)?.namedBy?.person.userId).toBe(two)
  })

  it('shows a client to the assigned officer only, and lets only the named one open its console', async () => {
    const two = await newDeskOfficer()
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: two, assignment: 'assisting', reason: REASON })
    expect((await clientsForDesk(asDesk(two))).map((client) => [client.orgId, client.namedAsOfficer])).toEqual([[REALTY, false]])
    expect(await code(() => openDeskClient(asDesk(two), { orgId: REALTY }))).toBe('not_permitted')
    expect(await code(() => openDeskClient(asDesk(two), { orgId: ESTATES }))).toBe('not_found')
    /* Fatima's own list is unchanged: Demo Estates, named. */
    expect((await clientsForDesk(h.as('managed-officer'))).map((client) => client.orgId)).toEqual([ESTATES])
  })

  it('gives an officer of another desk nothing', async () => {
    const { orgId: otherDesk } = await createOrganisationForPlatform(h.as('platform-admin'), { type: 'managed_service', name: 'Demo Other Desk', ownerName: 'Demo Other Owner', ownerEmail: 'demo.other.owner@example.test' })
    const other = await newDeskOfficer('officer', otherDesk, 'demo.other.officer@example.test')
    expect(await clientsForDesk(asDesk(other, 'officer', otherDesk))).toEqual([])
    expect(await code(() => openDeskClient(asDesk(other, 'officer', otherDesk), { orgId: ESTATES }))).toBe('not_found')
    /* Assigning that officer for a client named by the first desk is a conflict, not a second named officer. */
    expect(await code(() => assignDeskOfficer(h.as('platform-admin'), { managedOrgId: otherDesk, clientOrgId: ESTATES, userId: other, assignment: 'named', reason: REASON }))).toBe('conflict')
  })

  it('ends access when the assignment ends', async () => {
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: FATIMA, assignment: 'none', reason: REASON })
    expect(await clientsForDesk(h.as('managed-officer'))).toEqual([])
    expect(await code(() => openDeskClient(h.as('managed-officer'), { orgId: ESTATES }))).toBe('not_found')
  })

  it('records every change officer-only on the client and the desk, never changing an earlier entry; agents see none of it', async () => {
    const two = await newDeskOfficer()
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: two, assignment: 'assisting', reason: REASON })
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: two, assignment: 'none', reason: REASON })
    const officerView = deskEvents(await eventsAs(deskCaller(FATIMA, 'officer'), ESTATES))
    expect(officerView.map((event) => event.kind)).toEqual(['desk.assignment_made', 'desk.assignment_ended'])
    expect(officerView.every((event) => event.officerOnly && event.actor === 'user-demo-platform-admin')).toBe(true)
    expect(deskEvents(await eventsAs(deskCaller(FATIMA, 'officer'), DESK)).map((event) => event.kind)).toEqual(['desk.assignment_made', 'desk.assignment_ended'])
    /* The client's agent and owner see no trace of the desk's assignments. */
    expect(deskEvents(await eventsAs(callerOf('user-demo-estates-agent'), ESTATES))).toEqual([])
    /* The reason is kept as a fingerprint only. */
    expect(JSON.stringify(officerView)).not.toContain('cover while')
  })

  it('refuses a short reason, a deputy as named officer, someone not on the desk, and anyone outside the platform team', async () => {
    const deputy = await newDeskOfficer('deputy_officer')
    expect(await code(() => assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: deputy, assignment: 'assisting', reason: 'short' }))).toBe('invalid_input')
    expect(await code(() => assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: deputy, assignment: 'named', reason: REASON }))).toBe('invalid_input')
    expect(await code(() => assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: 'user-demo-agent', assignment: 'assisting', reason: REASON }))).toBe('invalid_input')
    expect(await code(() => assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: DEMO_ORGS.developments.id, userId: deputy, assignment: 'assisting', reason: REASON }))).toBe('invalid_input')
    expect(await code(() => assignDeskOfficer(h.as('managed-officer'), { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'named', reason: REASON }))).toBe('not_permitted')
    expect(await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: deputy, assignment: 'assisting', reason: REASON })).toMatchObject({ outcome: 'recorded' })
  })
})

/*
 * Copy pass (11 December 2026): the managed service flag on a client's plan was stored (billing records,
 * `managedService`; the plan chosen at setup) and never read by /admin/desks. The platform team now sees each
 * client's plan and is warned, not blocked, before naming a desk officer for a client on a self-serve plan.
 */
describe('the client plan beside a desk assignment', () => {
  it('reads each client plan: the setup plan, then a live subscription over it, and unknown when neither is on record', async () => {
    const before = new Map((await desksForPlatform(h.as('platform-admin'))).clients.map((client) => [client.orgId, client.plan]))
    expect(before.get(REALTY)).toBe('self_serve')
    expect(before.get(ESTATES)).toBe('managed')
    expect(before.get(DEMO_ORGS.dealer.id)).toBe('unknown')
    await h.base().gateways.billingRecords.append({
      kind: 'subscription', orgId: REALTY, sourceId: 'evt_demo_copy_pass', customerId: 'cus_demo', subscriptionId: 'sub_demo', status: 'active', planId: 'brokerage_managed', quantity: 3,
      managedService: true, periodStart: '2026-12-01T00:00:00.000Z', periodEnd: '2027-01-01T00:00:00.000Z', observedAt: '2026-12-01T00:00:00.000Z',
    })
    const after = new Map((await desksForPlatform(h.as('platform-admin'))).clients.map((client) => [client.orgId, client.plan]))
    expect(after.get(REALTY)).toBe('managed')
  })

  it('names a desk officer for a client on a self-serve plan, recorded as for any client, and says the plan', async () => {
    const result = await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'assisting', reason: REASON })
    expect(result).toEqual({ outcome: 'recorded', clientPlan: 'self_serve' })
    const named = await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: ESTATES, userId: FATIMA, assignment: 'assisting', reason: REASON })
    expect(named.clientPlan).toBe('managed')
  })
})
