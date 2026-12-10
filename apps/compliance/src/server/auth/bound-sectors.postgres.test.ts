/**
 * The dealer, corporate service provider and auditor use-cases beyond the
 * main paths of bound-usecases.postgres.test.ts, each as the person who uses
 * it on a store bound to them (supabase mode), with the people who must be
 * refused: a dealer's sales, customers, payments in parts, the dealer report
 * through to its filing, customer and supplier risk, custody documents and
 * decisions; an engagement's checks, the officer's list and decision, and a
 * report about it, at a corporate service provider and at an audit firm.
 *
 * On PGlite with every migration and, when IDENTLAYER_TEST_DATABASE_URL names
 * a throwaway Postgres server (docs/SUPABASE.md), on that server too. The
 * workspaces open only for demo organisations (src/config/availability.ts),
 * whose ids are not uuids, so this file opens them for its own organisations.
 */
import type { Caller } from '@identlayer/core'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addCustodyDocument,
  addDealerPayment,
  addEngagementOwner,
  assessDealerRisk,
  assessEngagementRisk,
  checkEngagementParty,
  dealerCustomerForOfficer,
  dealerCustomerForSales,
  dealerCustomersForOfficer,
  dealerCustomersForSales,
  dealerQueue,
  dealerSaleForOfficer,
  dealerSaleForSales,
  dealerSalesHome,
  engagementForOfficer,
  engagementForStaff,
  engagementsForOfficer,
  engagementsForStaff,
  engagementWorkspace,
  flagSuspicion,
  markReportFiled,
  markReportReady,
  openEngagement,
  openSupplierFile,
  recordDealerSale,
  recordDecision,
  recordSupplierOrigin,
  supplierFileForOfficer,
  suppliersForOfficer,
} from '../usecases'
import { boundCaller, boundWorld, code } from './bound-fixture'

vi.mock('../../config/availability', async (original) => {
  const actual = await original<typeof import('../../config/availability')>()
  return { ...actual, workspaceOpenFor: () => true }
})

const DEALER = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const CSP = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e'
const AUDIT = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f'
const OTHER_DEALER = '4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f80'

const person = (n: number) => `5e6f7a8b-9c0d-4e1f-a2b3-${String(n).padStart(12, '0')}`
const C = {
  dealerOfficer: boundCaller(person(1), DEALER, 'officer'),
  dealerSales: boundCaller(person(2), DEALER, 'agent'),
  dealerOwner: boundCaller(person(3), DEALER, 'owner'),
  dealerViewer: boundCaller(person(4), DEALER, 'viewer'),
  cspOfficer: boundCaller(person(5), CSP, 'officer'),
  cspStaff: boundCaller(person(6), CSP, 'agent'),
  auditOfficer: boundCaller(person(7), AUDIT, 'officer'),
  auditStaff: boundCaller(person(8), AUDIT, 'agent'),
  otherDealerOfficer: boundCaller(person(9), OTHER_DEALER, 'officer'),
  otherDealerSales: boundCaller(person(10), OTHER_DEALER, 'agent'),
} satisfies Record<string, Caller>

const ORGS = [
  { id: DEALER, slug: 'bound-sector-dealer', pack: 'ae.dpms', officer: C.dealerOfficer.userId },
  { id: CSP, slug: 'bound-sector-csp', pack: 'ae.csp', officer: C.cspOfficer.userId },
  { id: AUDIT, slug: 'bound-sector-audit', pack: 'ae.auditors', officer: C.auditOfficer.userId },
  { id: OTHER_DEALER, slug: 'bound-sector-other-dealer', pack: 'ae.dpms', officer: C.otherDealerOfficer.userId },
]

/* Words of compliance's own work. None of them may reach sales or engagement staff. */
const OFFICER_WORDS = /\b(DPMSR|REAR|STR|SAR|goAML)\b|report|suspici|rating|red flag|DEMO-GOAML|Demo grounds|Demo reason/i

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    async function setUp() {
      db = await open()
      return boundWorld(db, ORGS, Object.values(C))
    }

    it('runs a dealer sale from sales through the report and the decision, and sales never learn of the report', async () => {
      const { bare, as, raw } = await setUp()
      const sales = as(C.dealerSales)
      const at = await recordDealerSale(sales, { newCustomer: { kind: 'individual', displayName: 'Demo Bound Cash Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' }, goods: 'Gold bangles, 21 carat', reference: 'DEMO-INV-1', amountAed: 30_000, method: 'cash' })
      const under = await recordDealerSale(sales, { newCustomer: { kind: 'individual', displayName: 'Demo Bound Small Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' }, goods: 'Gold ring', reference: 'DEMO-INV-2', amountAed: 30_000, method: 'cash' })
      /* Paid in parts: the second part takes the sale over the dealer report amount. */
      expect(await code(addDealerPayment(sales, { saleId: at.saleId, method: 'cash', amountAed: 25_000 }))).toBe('ok')
      expect(await code(addDealerPayment(sales, { saleId: under.saleId, method: 'bank_transfer', amountAed: 25_000 }))).toBe('ok')
      /* Another sale for the same customer. */
      expect(await code(recordDealerSale(sales, { customerId: at.customerId, goods: 'Gold chain', amountAed: 4_000, method: 'bank_transfer' }))).toBe('ok')

      /* Read as the officer past the second factor: the database shows reports to no one else. */
      const officerStore = raw(C.dealerOfficer.userId)
      const reports = await officerStore.reports.list(C.dealerOfficer, DEALER, { dealId: at.saleId })
      expect(reports.map((report) => report.type)).toEqual(['DPMSR'])
      expect(await officerStore.reports.list(C.dealerOfficer, DEALER, { dealId: under.saleId })).toEqual([])

      /* Sales read their sales and customers, and the two sales read alike. */
      const home = await dealerSalesHome(sales)
      expect(home.sales.map((item) => item.saleId)).toEqual(expect.arrayContaining([at.saleId, under.saleId]))
      const atView = await dealerSaleForSales(sales, { saleId: at.saleId })
      const underView = await dealerSaleForSales(sales, { saleId: under.saleId })
      expect(Object.keys(atView).sort()).toEqual(Object.keys(underView).sort())
      expect(atView.sale.status).toBe(underView.sale.status)
      const customers = await dealerCustomersForSales(sales)
      expect(customers.customers.map((item) => item.partyId)).toEqual(expect.arrayContaining([at.customerId, under.customerId]))
      const customer = await dealerCustomerForSales(sales, { customerId: at.customerId })
      expect(JSON.stringify([home, atView, underView, customers, customer])).not.toMatch(OFFICER_WORDS)

      /* The officer, on a store bound to them. */
      const officer = as(C.dealerOfficer)
      const queue = await dealerQueue(officer)
      expect(queue.reports.some((item) => item.sale?.saleId === at.saleId && item.type === 'DPMSR')).toBe(true)
      const officerView = await dealerSaleForOfficer(officer, { saleId: at.saleId })
      expect(officerView.reports.map((report) => report.type)).toEqual(['DPMSR'])
      expect((await dealerCustomersForOfficer(officer)).map((row) => row.customerId)).toEqual(expect.arrayContaining([at.customerId, under.customerId]))
      expect(await code(assessDealerRisk(officer, { partyId: at.customerId, context: 'customer', observations: ['adverse_media'], redFlags: ['dpms.flag.requests.3'] }))).toBe('ok')
      const customerForOfficer = await dealerCustomerForOfficer(officer, { customerId: at.customerId })
      expect(customerForOfficer.risk).not.toBeNull()
      /* The officer's rating stays off the party row sales read. */
      expect((await bare.parties.get(DEALER, at.customerId))?.riskRating ?? null).toBeNull()

      const reportId = reports[0]?.id ?? ''
      expect(await code(markReportReady(sales, { reportId }))).toBe('not_permitted')
      expect(await code(markReportReady(officer, { reportId }))).toBe('ok')
      expect(await code(markReportFiled(officer, { reportId, goamlReference: 'DEMO-GOAML-BOUND-1', filedOn: '2026-12-09' }))).toBe('ok')
      expect(await code(flagSuspicion(officer, { reportType: 'STR', dealId: under.saleId, reason: 'Demo grounds: the customer asked to split the payment.' }))).toBe('ok')
      /* Going ahead waits on the identity check the engine asks for: the officer is told why, and nothing is written. */
      expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: at.saleId, decision: 'proceed', reason: 'Demo reason: cleared.' }))).toBe('blocked')
      expect(await code(recordDecision(officer, { subjectType: 'party', subjectId: at.customerId, decision: 'hold', reason: 'Demo reason: waiting for identity.' }))).toBe('ok')
      expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: at.saleId, decision: 'hold', reason: 'Demo reason: waiting for identity.' }))).toBe('ok')
      expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: under.saleId, decision: 'decline', reason: 'Demo reason: declined.' }))).toBe('ok')

      /* Sales read both outcomes, and the declined sale says nothing of the report behind it. */
      const after = await dealerSalesHome(sales)
      expect(after.sales.find((item) => item.saleId === at.saleId)?.status).toBe('with_compliance')
      expect(after.sales.find((item) => item.saleId === under.saleId)?.status).toBe('declined')
      const declined = await dealerSaleForSales(sales, { saleId: under.saleId })
      expect(JSON.stringify([after, declined, await dealerCustomerForSales(sales, { customerId: under.customerId })])).not.toMatch(OFFICER_WORDS)

      /* Refusals: sales, the owner and a viewer decide nothing; the viewer sells nothing; another dealer reads nothing. */
      for (const who of [C.dealerSales, C.dealerOwner, C.dealerViewer]) {
        expect(await code(recordDecision(as(who), { subjectType: 'deal', subjectId: under.saleId, decision: 'proceed', reason: 'x' })), who.role).toBe('not_permitted')
        expect(await code(assessDealerRisk(as(who), { partyId: at.customerId, context: 'customer' })), who.role).toBe('not_permitted')
      }
      expect(await code(recordDealerSale(as(C.dealerViewer), { newCustomer: { kind: 'individual', displayName: 'Demo X', residenceCountry: 'AE', nationalityCountry: 'AE' }, goods: 'Gold', amountAed: 10, method: 'cash' }))).toBe('not_permitted')
      expect(await code(dealerSaleForSales(as(C.otherDealerSales), { saleId: at.saleId }))).toBe('not_found')
      expect(await code(dealerSaleForOfficer(as(C.otherDealerOfficer), { saleId: at.saleId }))).toBe('not_found')
      expect(await code(addDealerPayment(as(C.otherDealerSales), { saleId: at.saleId, method: 'cash', amountAed: 1 }))).toBe('not_found')
      /* The database: sales and the other dealer read no report, risk or decision row, whatever the app does. */
      for (const userId of [C.dealerSales.userId, C.otherDealerOfficer.userId]) {
        expect(await raw(userId).riskAssessments.list(DEALER)).toEqual([])
        expect(await raw(userId).decisions.list(DEALER)).toEqual([])
      }
      /* An officer before the second factor reads nothing of the dealer (the database shows them no organisation row) and decides nothing. */
      expect(await code(dealerQueue(as(C.dealerOfficer, 'aal1')))).toBe('not_found')
      expect(await code(recordDecision(as(C.dealerOfficer, 'aal1'), { subjectType: 'deal', subjectId: under.saleId, decision: 'proceed', reason: 'x' }))).not.toBe('ok')
    }, 180_000)

    it('keeps a gold supplier file with custody documents and a supplier rating, for the dealer officer only', async () => {
      const { bare, as } = await setUp()
      const officer = as(C.dealerOfficer)
      const { supplierId } = await openSupplierFile(officer, { kind: 'company', displayName: 'Demo Bound Refinery LLC', country: 'AE' })
      await recordSupplierOrigin(officer, { supplierId, originCountry: 'AE', goldForm: 'melted_recyclable', description: 'Demo origin note.' })
      expect(await code(addCustodyDocument(officer, { supplierId, kind: 'proof_of_origin', reference: 'DEMO-COO-1', issuedOn: '2026-12-01', note: 'Demo certificate seen.' }))).toBe('ok')
      expect(await code(assessDealerRisk(officer, { partyId: supplierId, context: 'supplier', observations: ['supply_chain_location_risk'], redFlags: ['dpms.flag.sourcing_supplier.3'] }))).toBe('ok')
      expect(await code(recordDecision(officer, { subjectType: 'party', subjectId: supplierId, decision: 'hold', reason: 'Demo reason: waiting for the assay.' }))).toBe('ok')
      const listed = await suppliersForOfficer(officer)
      expect(listed.suppliers.map((item) => item.supplierId)).toContain(supplierId)
      expect(listed.mayPrepare).toBe(true)
      const file = await supplierFileForOfficer(officer, { supplierId })
      expect(JSON.stringify(file)).toContain('DEMO-COO-1')
      expect((await bare.riskAssessments.list(DEALER)).filter((row) => row.subjectType === 'supplier_file').length).toBe(3)

      for (const who of [C.dealerSales, C.dealerOwner, C.otherDealerOfficer]) {
        expect(await code(addCustodyDocument(as(who), { supplierId, kind: 'other', reference: 'DEMO-X', note: '' })), who.role).not.toBe('ok')
      }
      for (const who of [C.dealerSales, C.dealerOwner, C.dealerViewer]) {
        expect(await code(openSupplierFile(as(who), { kind: 'company', displayName: 'Demo Other Supplier', country: 'AE' })), who.role).not.toBe('ok')
      }
      expect(await code(supplierFileForOfficer(as(C.otherDealerOfficer), { supplierId }))).toBe('not_found')
      expect((await bare.riskAssessments.list(DEALER)).filter((row) => row.subjectType === 'supplier_file').length).toBe(3)
    }, 180_000)

    for (const [label, staffCaller, officerCaller, orgId, serviceId, otherStaff] of [
      ['a corporate service provider', C.cspStaff, C.cspOfficer, CSP, 'nominee_shareholder', C.auditStaff],
      ['an audit firm', C.auditStaff, C.auditOfficer, AUDIT, 'accounts', C.cspStaff],
    ] as const) {
      it(`runs an engagement at ${label}: checks, the officer list, a report and a decision, and staff never learn of the report`, async () => {
        const { bare, as } = await setUp()
        const staff = as(staffCaller)
        expect((await engagementWorkspace(staff)).canWrite).toBe(true)
        const opened = await openEngagement(staff, {
          serviceId,
          title: 'Demo bound engagement',
          reference: 'DEMO-ENG-BOUND',
          client: { kind: 'company', displayName: 'Demo Bound Client Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
        })
        const { ownerPartyId } = await addEngagementOwner(staff, { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: 'Demo Bound Owner', ownershipPercent: 100 })
        /* Run checks: the identity check through the provider and screening through the system port. */
        expect(await checkEngagementParty(staff, { engagementId: opened.engagementId, partyId: ownerPartyId })).toEqual({ identity: 'passed', screened: true })
        expect(await code(checkEngagementParty(staff, { engagementId: opened.engagementId, partyId: opened.clientPartyId }))).toBe('ok')
        const screened = (await bare.screenings.list(orgId, { partyId: ownerPartyId })).length
        expect(screened).toBeGreaterThan(0)
        const before = await engagementForStaff(staff, { engagementId: opened.engagementId })

        const officer = as(officerCaller)
        expect((await engagementsForOfficer(officer)).engagements.map((row) => row.engagementId)).toContain(opened.engagementId)
        expect(await code(assessEngagementRisk(officer, { engagementId: opened.engagementId }))).toBe('ok')
        expect(await code(flagSuspicion(officer, { reportType: 'SAR', dealId: opened.engagementId, partyId: opened.clientPartyId, reason: 'Demo grounds for a test.' }))).toBe('ok')
        expect((await engagementForOfficer(officer, { engagementId: opened.engagementId })).reporting.reports.length).toBeGreaterThan(0)
        expect((await engagementsForOfficer(officer)).engagements.find((row) => row.engagementId === opened.engagementId)?.reportsOpen).toBe(1)
        const after = await engagementForStaff(staff, { engagementId: opened.engagementId })
        expect(after).toEqual(before)
        expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: opened.engagementId, decision: 'decline', reason: 'Demo reason: declined.' }))).toBe('ok')
        const decided = await engagementForStaff(staff, { engagementId: opened.engagementId })
        expect(decided.outcome).toBe('declined')
        const list = await engagementsForStaff(staff)
        expect(JSON.stringify([before, decided, list])).not.toMatch(OFFICER_WORDS)

        /* Refusals: staff decide and flag nothing; the other firm reads and checks nothing here. */
        expect(await code(recordDecision(staff, { subjectType: 'deal', subjectId: opened.engagementId, decision: 'proceed', reason: 'x' }))).toBe('not_permitted')
        expect(await code(flagSuspicion(staff, { reportType: 'SAR', dealId: opened.engagementId, reason: 'x' }))).toBe('not_permitted')
        expect(await code(engagementForStaff(as(otherStaff), { engagementId: opened.engagementId }))).toBe('not_found')
        expect(await code(checkEngagementParty(as(otherStaff), { engagementId: opened.engagementId, partyId: ownerPartyId }))).toBe('not_found')
        expect((await bare.screenings.list(orgId, { partyId: ownerPartyId })).length).toBe(screened)
      }, 180_000)
    }
  })
}

suite('dealer, provider and auditor use-cases on a store bound to the person (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('dealer, provider and auditor use-cases on a store bound to the person (Postgres server)', () => createServerTestDatabase(serverUrl))
}
