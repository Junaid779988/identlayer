/**
 * Trusts leftovers pass (11 December 2026):
 * 1. the console ownership section of a company customer shows a trust held
 *    beneath it with its group of beneficiaries, and a trust's own section
 *    names the source of its roles (ER-058);
 * 2. the class of beneficiaries is recorded only by the holder of the trust's
 *    own link or by an officer or deputy, through the base use case too;
 * 3. /admin/desks reads the plan recorded when an assignment was made, not
 *    the client's plan today.
 */
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import en from '../../messages/en/console.json'
import adminEn from '../../messages/en/admin.json'
import { DEMO_ORGS } from '../personas'
import { addOwner, addParty, assignDeskOfficer, createDeal, desksForPlatform, partyForOfficer, recordBeneficiaryClass, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

async function companyWithTrust(h: Harness) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Leftovers Court', unit: '7', tenure: 'freehold', priceAed: 3_100_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Kennet Holdings Limited', residenceCountry: 'GB', nationalityCountry: 'GB' })
  const { owner: trust } = await addOwner(agent, { parentPartyId: company.id, dealId: deal.id, kind: 'legal_arrangement', displayName: 'Demo Lune Family Trust', ownershipPercent: 60, controlBasis: 'shares' })
  await addOwner(agent, { parentPartyId: trust.id, dealId: deal.id, kind: 'individual', displayName: 'Demo Trustee Achebe', role: 'trustee' })
  return { deal, company, trust }
}

describe('the console ownership tree of a company with a trust beneath it', () => {
  it('shows the trust\'s group of beneficiaries beneath the trust, and nowhere else', async () => {
    const h = await seededHarness()
    const { company, trust } = await companyWithTrust(h)
    const before = await partyForOfficer(h.as('officer'), { partyId: company.id })
    const node = before.ownership?.tree.children.find((child) => child.partyId === trust.id)
    expect(node?.beneficiaryClass).toBeNull()

    await recordBeneficiaryClass(h.as('officer'), { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' })
    const view = await partyForOfficer(h.as('officer'), { partyId: company.id })
    const trustNode = view.ownership?.tree.children.find((child) => child.partyId === trust.id)
    expect(trustNode).toMatchObject({ kind: 'legal_arrangement', beneficiaryClass: 'Demo grandchildren of the settlor' })
    /* Its trustee is still beneath it; the company and the trustee carry no group. */
    expect(trustNode?.children.map((child) => [child.name, child.role, child.beneficiaryClass])).toEqual([['Demo Trustee Achebe', 'trustee', null]])
    expect(view.ownership?.tree.beneficiaryClass).toBeNull()
    /* The customer's own group line is only for a trust customer. */
    expect(view.ownership?.beneficiaryClass).toBeNull()
    /* A company's section cites no trust rule. */
    expect(view.ownership?.arrangementSource).toBeNull()
  })

  it('words a trust\'s ownership section for a trust and cites ER-058 beside the ownership rule', async () => {
    const h = await seededHarness()
    const { trust } = await companyWithTrust(h)
    const view = await partyForOfficer(h.as('officer'), { partyId: trust.id })
    expect(view.ownership?.thresholdSource).toMatchObject({ requirementId: 'ER-055' })
    expect(view.ownership?.arrangementSource).toMatchObject({ requirementId: 'ER-058' })
    expect(en.ownership.body).toContain('controls the company')
    expect(en.ownership.bodyTrust).toContain('controls the trust')
    expect(en.ownership.bodyTrust).not.toContain('company')
  })
})

describe('who records a trust\'s class of beneficiaries through the base use case', () => {
  it('refuses every staff member who is not an officer or deputy, before reading the trust', async () => {
    const h = await seededHarness()
    const { trust } = await companyWithTrust(h)
    const input = { partyId: trust.id, beneficiaryClass: 'Demo heirs of the settlor' }
    /* The agent on the deal could record it before this pass. */
    for (const who of ['agent', 'agent-2', 'owner', 'viewer', 'platform-admin', 'developer-owner'] as const) {
      expect(await code(recordBeneficiaryClass(h.as(who), input)), who).toBe('not_permitted')
    }
    /* The same answer for a trust that does not exist: nothing is learned about the id. */
    expect(await code(recordBeneficiaryClass(h.as('agent'), { ...input, partyId: 'party-demo-no-such-trust' }))).toBe('not_permitted')
    expect((await h.host.store.parties.get(REALTY, trust.id))?.beneficiaryClass ?? null).toBeNull()
    await recordBeneficiaryClass(h.as('deputy'), input)
    expect((await h.host.store.parties.get(REALTY, trust.id))?.beneficiaryClass).toBe('Demo heirs of the settlor')
  })

  it('lets the officer record it', async () => {
    const h = await seededHarness()
    const { trust } = await companyWithTrust(h)
    await recordBeneficiaryClass(h.as('officer'), { partyId: trust.id, beneficiaryClass: 'Demo heirs of the settlor' })
    expect((await h.host.store.parties.get(REALTY, trust.id))?.beneficiaryClass).toBe('Demo heirs of the settlor')
  })
})

describe('the plan mark on a desk assignment', () => {
  it('shows the plan recorded when the officer was assigned, not the client\'s plan today', async () => {
    const h = await seededHarness()
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'named', reason: 'Demo reason: the client asked for the desk to act for it' })
    const row = async () => (await desksForPlatform(h.as('platform-admin'))).desks.find((desk) => desk.orgId === DESK)?.assignments.find((item) => item.clientOrgId === REALTY)
    expect((await row())?.clientPlan).toBe('self_serve')

    /* The client then moves to the managed service plan: a live subscription from today's month. */
    const now = new Date()
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    await h.base().gateways.billingRecords.append({
      kind: 'subscription', orgId: REALTY, sourceId: 'evt_demo_leftovers', customerId: 'cus_demo_leftovers', subscriptionId: 'sub_demo_leftovers', status: 'active', planId: 'brokerage_managed', quantity: 3,
      managedService: true, periodStart: start.toISOString(), periodEnd: end.toISOString(), observedAt: start.toISOString(),
    })
    const view = await desksForPlatform(h.as('platform-admin'))
    expect(view.clients.find((client) => client.orgId === REALTY)?.plan).toBe('managed')
    expect((await row())?.clientPlan).toBe('self_serve')

    /* Changing the assignment keeps the plan recorded when it was made; the store refuses a change of it. */
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'assisting', reason: 'Demo reason: the client named its own officer' })
    expect((await row())?.clientPlan).toBe('self_serve')
    const stored = (await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY }))[0]
    await expect(h.host.store.managedAssignments.update(DESK, stored?.id ?? '', { clientPlan: 'managed' })).rejects.toThrow('never changed')
    expect(adminEn.desks.selfServeAssigned).toBe('On a self-serve plan when assigned')
  })

  it('records the plan in the seed, and says so where none was recorded', async () => {
    const h = await seededHarness()
    const estates = (await desksForPlatform(h.as('platform-admin'))).desks.find((desk) => desk.orgId === DESK)?.assignments.find((item) => item.clientOrgId === DEMO_ORGS.estates.id)
    expect(estates?.clientPlan).toBe('managed')
    const old = await h.host.store.managedAssignments.insert(DESK, { clientOrgId: DEMO_ORGS.dealer.id, userId: FATIMA, namedAsOfficer: false })
    const row = (await desksForPlatform(h.as('platform-admin'))).desks.find((desk) => desk.orgId === DESK)?.assignments.find((item) => item.id === old.id)
    expect(row?.clientPlan).toBeNull()
  })
})
