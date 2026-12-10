/**
 * The officer's deal page to brief 7.2 (officer pass, 10 December 2026): the
 * Payments card with the engine's own marker on the payment that calls for a
 * report, the agent in the subtitle, and links for owners as well as parties
 * from the console and the desk, with the same gates.
 */
import { requiredReports, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { packFor } from './_ctx'
import { dealFile } from './_facts'
import { dealForDecision, deskIssuePartyLink, deskStartDeal, issuePartyLink, UseCaseError, type StartDealInput } from './index'

const ESTATES = DEMO_ORGS.estates.id
const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'ok'
}

describe('the Payments card', () => {
  it('lists each payment once, and marks the cash payment the engine counts for the REAR, and only that one', async () => {
    const view = await dealForDecision(h.as('officer'), { dealId: h.seed.deals.creekVista })
    expect(view.paymentRows.map((row) => [row.method, row.amountAed, row.reports])).toEqual([
      ['bank_transfer', 1_790_000, []],
      ['cash', 60_000, ['REAR']],
    ])
    for (const row of view.paymentRows) expect(row.paidOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(view.payments.count).toBe(2)
  })

  it('takes the marker from the engine, not from a rule of its own: each marked payment is in a fired trigger', async () => {
    const view = await dealForDecision(h.as('officer'), { dealId: h.seed.deals.creekVista })
    const deal = await h.host.store.deals.get(REALTY, h.seed.deals.creekVista)
    const fired = requiredReports(await dealFile(h.as('officer'), deal!), [], await packFor(h.as('officer'))).reports
    const marked = view.paymentRows.filter((row) => row.reports.length > 0).map((row) => row.id)
    expect(marked).toEqual(fired.flatMap((report) => report.triggers.flatMap((trigger) => trigger.paymentIds)))
  })

  it('a deal under the cash threshold has no marker', async () => {
    const view = await dealForDecision(h.as('officer'), { dealId: h.seed.deals.marinaGate })
    expect(view.paymentRows.every((row) => row.reports.length === 0)).toBe(true)
  })

  it('is not open to the agent: the view refuses them', async () => {
    expect(await code(dealForDecision(h.as('agent'), { dealId: h.seed.deals.creekVista }))).toBe('not_permitted')
  })
})

describe('the subtitle', () => {
  it('names the deal agent', async () => {
    const view = await dealForDecision(h.as('officer'), { dealId: h.seed.deals.creekVista })
    expect(view.agent).toEqual({ kind: 'person', name: 'Demo Agent' })
  })
})

describe('owners on the party cards', () => {
  it('lists the owners traced beneath the company buyer, with their status', async () => {
    const view = await dealForDecision(h.as('officer'), { dealId: h.seed.deals.marinaGate })
    const holdings = view.partyDetail.find((party) => party.partyId === h.seed.parties.demoHoldings)
    expect(holdings?.owners).toHaveLength(2)
    for (const owner of holdings?.owners ?? []) expect(owner.name).toContain('Demo')
    const individual = (await dealForDecision(h.as('officer'), { dealId: h.seed.deals.creekVista })).partyDetail
    for (const party of individual) expect(party.owners).toEqual([])
  })

  it('the console sends an owner a link on that deal with the workspace gate: officer, deputy and owner yes, viewer no, another deal no', async () => {
    const holdings = (await dealForDecision(h.as('officer'), { dealId: h.seed.deals.marinaGate })).partyDetail.find((party) => party.partyId === h.seed.parties.demoHoldings)
    const owner = holdings?.owners[0]?.partyId ?? ''
    for (const persona of ['officer', 'deputy', 'owner'] as const) {
      const issued = await issuePartyLink(h.as(persona), { partyId: owner, dealId: h.seed.deals.marinaGate })
      expect(issued.url, persona).toContain('/l/')
    }
    expect(await code(issuePartyLink(h.as('viewer'), { partyId: owner, dealId: h.seed.deals.marinaGate }))).toBe('not_permitted')
    expect(await code(issuePartyLink(h.as('officer'), { partyId: owner, dealId: h.seed.deals.creekVista }))).toBe('invalid_input')
  })
})

describe('the desk sends owner links too', () => {
  const DEAL: StartDealInput = {
    type: 'sale',
    emirate: 'Dubai',
    community: 'Demo Desk Gardens',
    unit: '14',
    tenure: 'freehold',
    priceAed: 2_400_000,
    expectedPaymentMethods: ['bank_transfer'],
    parties: [{ side: 'buyer', kind: 'company', displayName: 'Demo Desk Holdings LLC' }],
  }

  it('for an owner beneath the client party, with the desk line; never for another client', async () => {
    const inEstates = () => h.as('managed-officer', ESTATES)
    const { dealId, partyIds } = await deskStartDeal(inEstates(), DEAL)
    const company = partyIds[0] ?? ''
    const owner = await h.host.store.parties.insert(ESTATES, { kind: 'individual', displayName: 'Demo Desk Owner', residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'invited' })
    await h.host.store.partyLinks.insert(ESTATES, { parentPartyId: company, childPartyId: owner.id, role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false })

    const view = await dealForDecision(inEstates(), { dealId })
    expect(view.partyDetail[0]?.owners).toEqual([{ partyId: owner.id, name: 'Demo Desk Owner', status: 'invited' }])

    const issued = await deskIssuePartyLink(inEstates(), { partyId: owner.id, dealId })
    expect(issued.url).toContain('/l/')
    const desk = (await h.host.store.events.list({ userId: 'user-demo-managed-officer', orgId: DESK, role: 'officer', orgType: 'managed_service' }, DESK)) as EventRecord[]
    expect(desk.at(-1)).toMatchObject({ kind: 'desk.link_issued', subjectId: ESTATES, officerOnly: true })

    /* The same owner from another client's console is not there. */
    expect(await code(deskIssuePartyLink(h.as('managed-officer', REALTY), { partyId: owner.id, dealId }))).not.toBe('ok')
  })
})
