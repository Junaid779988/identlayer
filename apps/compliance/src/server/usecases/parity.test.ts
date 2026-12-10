/**
 * Parity pass (10 December 2026): rules that must hold the same in both
 * modes and on the server as well as the form. Local store here; the store
 * rules are also run on PGlite and Postgres in packages/db (contract.ts,
 * inspection-zip.test.ts).
 *
 *  - A payment's paidOn after today in Dubai is refused by the server.
 *  - A filing's filed_at is the moment it is recorded, on the store's clock,
 *    never the goAML day the officer types (open question 194).
 *  - An officer named directly counts as a seat once named, and naming one is
 *    never refused for want of a seat (open questions 129 and 153).
 */
import { addDays, dubaiDate, dubaiDateOfInstant } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { callerOf, seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import {
  addDealerPayment,
  chooseSector,
  createDeal,
  markReportFiled,
  markReportReady,
  recordDealerSale,
  recordPayment,
  reportForOfficer,
  reportsForOfficer,
  saveOrganisationDetails,
  seatsUsed,
  signUpOrganisation,
  submitOfficerApproval,
  UseCaseError,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : (error as Error).message
  }
}

const property = { type: 'sale', emirate: 'Dubai', community: 'Demo Parity Gardens', unit: '4', tenure: 'freehold', priceAed: 1_500_000 } as const

describe('a payment dated in the future is refused on the server', () => {
  it('takes today in Dubai and refuses tomorrow, at 21:30 UTC when the UTC date is a day behind', async () => {
    const { deal } = await createDeal(h.as('agent'), property)
    /* 21:30 UTC on 9 December is 01:30 on 10 December in Dubai. */
    h.now = new Date('2026-12-09T21:30:00.000Z')
    const dubaiToday = dubaiDate(h.now)
    expect(dubaiToday).toBe('2026-12-10')
    expect(await code(recordPayment(h.as('agent'), { dealId: deal.id, method: 'bank_transfer', amountAed: 10_000, paidOn: dubaiToday }))).toBe('ok')
    const before = (await h.host.store.payments.list(REALTY, { dealId: deal.id })).length
    const refused = await recordPayment(h.as('agent'), { dealId: deal.id, method: 'bank_transfer', amountAed: 10_000, paidOn: addDays(dubaiToday, 1) }).catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(UseCaseError)
    expect(refused).toMatchObject({ code: 'invalid_input', details: ['paidOn: Use today or an earlier date'] })
    expect((await h.host.store.payments.list(REALTY, { dealId: deal.id })).length).toBe(before)
    /* No date at all is still allowed. */
    expect(await code(recordPayment(h.as('agent'), { dealId: deal.id, method: 'cash', amountAed: 1_000 }))).toBe('ok')
  })
})

describe("a dealer's payment dated in the future is refused on the server (parity review)", () => {
  it('refuses a new sale dated tomorrow in Dubai and leaves no sale, customer or payment behind; refuses a later payment too', async () => {
    const dealer = DEMO_ORGS.dealer.id
    const sales = h.as('dealer-sales')
    h.now = new Date('2026-12-09T21:30:00.000Z')
    const tomorrow = addDays(dubaiDate(h.now), 1)
    const counts = async () => ({
      deals: (await h.host.store.deals.list(dealer)).length,
      parties: (await h.host.store.parties.list(dealer)).length,
      payments: (await h.host.store.payments.list(dealer)).length,
    })
    const before = await counts()
    const refused = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Future Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold ring, 22 carat',
      amountAed: 12_000,
      method: 'cash',
      paidOn: tomorrow,
    }).catch((error: unknown) => error)
    expect(refused).toMatchObject({ code: 'invalid_input', details: ['paidOn: Use today or an earlier date'] })
    expect(await counts()).toEqual(before)
    const { saleId } = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Today Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold ring, 22 carat',
      amountAed: 12_000,
      method: 'cash',
      paidOn: dubaiDate(h.now),
    })
    const paid = (await h.host.store.payments.list(dealer)).length
    expect(await code(addDealerPayment(sales, { saleId, method: 'cash', amountAed: 1_000, paidOn: tomorrow }))).toBe('invalid_input')
    expect((await h.host.store.payments.list(dealer)).length).toBe(paid)
  })
})

describe("a filing's filed_at", () => {
  it('is the moment it is recorded, on the store clock, whatever goAML day the officer gives; the proceed guard reads that date', async () => {
    const officer = h.as('officer')
    const draft = (await reportsForOfficer(officer)).drafts[0]
    if (draft === undefined) throw new Error('The seed should leave a report draft at Demo Realty')
    await markReportReady(officer, { reportId: draft.id })
    /* Recorded the next morning in Dubai, for a filing the officer made in goAML the day before. The store's clock is pinned to the same moment. */
    h.now = new Date('2026-12-10T06:30:00.000Z')
    h.host.setNow(h.now)
    const { filing } = await markReportFiled(h.as('officer'), { reportId: draft.id, goamlReference: 'DEMO-GOAML-PARITY-1', filedOn: '2026-12-09' })
    h.host.setNow(null)
    expect(filing.filedAt).toBe('2026-12-10T06:30:00.000Z')
    expect(filing.filedAt).toBe(filing.createdAt)
    const stored = await h.host.store.reports.get(callerOf('user-demo-officer'), REALTY, draft.id)
    expect(stored?.filedAt).toBe(filing.filedAt)
    /* The proceed guard's reportedOn (_facts.ts) is the Dubai date of filed_at: the day it was recorded, never before the goAML day. */
    expect(dubaiDateOfInstant(stored?.filedAt ?? '')).toBe('2026-12-10')
    /*
     * Parity review: the goAML day the officer typed is kept on the filing
     * and shown, not only in the event payload (an event keeps only the
     * hash of its payload, core events.ts).
     */
    expect(filing.goamlFiledOn).toBe('2026-12-09')
    const view = await reportForOfficer(h.as('officer'), { reportId: draft.id })
    expect(view.filing).toMatchObject({ goamlFiledOn: '2026-12-09' })
  })
})

describe('an officer named directly and seats', () => {
  it('counts as a seat once named, and naming one is not refused when every seat is taken', async () => {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Seats Owner', email: 'owner@demo-seats.test', organisationName: 'Demo Seats Brokerage' })
    const owner = buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'brokerage' })
    await saveOrganisationDetails(owner, { name: 'Demo Seats Brokerage', tradeLicenceNumber: 'DEMO-TL-9401', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    expect(await seatsUsed(owner)).toBe(1)
    /* One seat bought, and the owner holds it. */
    await h.gateways.billingRecords.append({
      kind: 'subscription',
      orgId,
      sourceId: 'evt_demo_parity_seats',
      customerId: 'cus_demo_parity',
      subscriptionId: 'sub_demo_parity',
      status: 'active',
      planId: 'brokerage',
      quantity: 1,
      managedService: false,
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2027-01-01T00:00:00.000Z',
      observedAt: h.now.toISOString(),
    })
    expect(await code(submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Seats Officer', email: 'officer@demo-seats.test' }, contentType: 'application/pdf', bytes: PDF }))).toBe('ok')
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role).sort()).toEqual(['officer', 'owner'])
    expect(await seatsUsed(owner)).toBe(2)
  })
})
