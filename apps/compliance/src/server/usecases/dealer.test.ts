/**
 * The dealer workspace (M12): sales, the dealer report trigger, the officer's
 * views, risk, and gold supplier files, against the seeded demo.
 */
import { supplierRequirements, type EventRecord } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { DEMO_ONLY_WORKSPACES, isDemoOrganisation, isOpen, workspaceOpenFor } from '../../config/availability'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addCustodyDocument,
  addDealerPayment,
  assessDealerRisk,
  dealerCustomerForOfficer,
  dealerCustomerForSales,
  dealerCustomersForOfficer,
  dealerCustomersForSales,
  dealerQueue,
  dealerSaleForOfficer,
  dealerSaleForSales,
  dealerSalesHome,
  flagSuspicion,
  markReportFiled,
  markReportReady,
  openSupplierFile,
  recordDealerSale,
  recordDecision,
  recordSupplierCheck,
  recordSupplierOrigin,
  supplierFileForOfficer,
  suppliersForOfficer,
  UseCaseError,
  type Ctx,
} from './index'

const DEALER = DEMO_ORGS.dealer.id
const REPORT_WORDS = /\b(DPMSR|REAR|STR|SAR|HRCA?|CNMR|PNMR|goAML)\b|report|suspici|risk|rating|match|red flag/i

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : (error as Error).name
  }
}

const sales = (h: Harness): Ctx => h.as('dealer-sales')
const officer = (h: Harness): Ctx => h.as('dealer-officer')

async function sale(h: Harness, input: { name: string; kind?: 'individual' | 'company'; amountAed: number; method: 'cash' | 'bank_transfer' | 'cheque' }) {
  return recordDealerSale(sales(h), {
    newCustomer: { kind: input.kind ?? 'individual', displayName: input.name, residenceCountry: 'AE', nationalityCountry: input.kind === 'company' ? null : 'AE' },
    goods: 'Gold chain, 18 carat',
    reference: null,
    amountAed: input.amountAed,
    method: input.method,
  })
}

async function reportsOn(h: Harness, saleId: string) {
  return (await officer(h).store.reports.list(officer(h).caller as never, DEALER, { dealId: saleId })).map((report) => ({ type: report.type, trigger: report.triggerRuleId, status: report.status }))
}

/** A sales view with ids, names, amounts and times taken out, so two sales can be compared word for word. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape)
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, shape(child)]))
  if (typeof value === 'number') return 0
  if (typeof value === 'string') return /^\d{4}-\d{2}-\d{2}/.test(value) || /demo-|Demo |^[0-9a-f]{64}$|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(value) ? 'x' : value
  return value
}

describe('availability', () => {
  it('opens the dealer workspace to demo organisations only, and keeps the sector coming next', () => {
    expect(isOpen('ae.dpms')).toBe(false)
    expect(DEMO_ONLY_WORKSPACES).toContain('ae.dpms')
    expect(isDemoOrganisation(DEALER)).toBe(true)
    expect(workspaceOpenFor('ae.dpms', DEALER)).toBe(true)
    expect(workspaceOpenFor('ae.dpms', 'org-3f1c9c1e-0000-4000-8000-000000000000')).toBe(false)
    expect(workspaceOpenFor('ae.real_estate', 'org-3f1c9c1e-0000-4000-8000-000000000000')).toBe(true)
  })

  it('refuses the dealer workspace to a real estate brokerage', async () => {
    const h = await seededHarness()
    expect(await code(dealerSalesHome(h.as('agent')))).toBe('not_configured')
    expect(await code(dealerQueue(h.as('officer')))).toBe('not_configured')
    expect(await code(recordDealerSale(h.as('agent'), { newCustomer: { kind: 'individual', displayName: 'Demo X' }, goods: 'Gold', amountAed: 60_000, method: 'cash' }))).toBe('not_configured')
  })
})

describe('the dealer report trigger', () => {
  it('drafts a dealer report for an individual paying AED 55,000 in cash, and not for AED 54,999', async () => {
    const h = await seededHarness()
    const at = await sale(h, { name: 'Demo Cash Buyer', amountAed: 55_000, method: 'cash' })
    const under = await sale(h, { name: 'Demo Small Buyer', amountAed: 54_999, method: 'cash' })
    expect(await reportsOn(h, at.saleId)).toEqual([{ type: 'DPMSR', trigger: 'dpmsr.individual_cash', status: 'draft' }])
    expect(await reportsOn(h, under.saleId)).toEqual([])
  })

  it('reads wire transfers for a company and not for an individual', async () => {
    const h = await seededHarness()
    const person = await sale(h, { name: 'Demo Wire Person', amountAed: 70_000, method: 'bank_transfer' })
    const company = await sale(h, { name: 'Demo Wire Company LLC', kind: 'company', amountAed: 55_000, method: 'bank_transfer' })
    const cheque = await sale(h, { name: 'Demo Cheque Company LLC', kind: 'company', amountAed: 90_000, method: 'cheque' })
    expect(await reportsOn(h, person.saleId)).toEqual([])
    expect(await reportsOn(h, company.saleId)).toEqual([{ type: 'DPMSR', trigger: 'dpmsr.entity_cash_or_wire', status: 'draft' }])
    expect(await reportsOn(h, cheque.saleId)).toEqual([])
  })

  it('adds up cash paid in parts on one sale, and keeps one draft', async () => {
    const h = await seededHarness()
    const first = await sale(h, { name: 'Demo Parts Buyer', amountAed: 30_000, method: 'cash' })
    expect(await reportsOn(h, first.saleId)).toEqual([])
    await addDealerPayment(sales(h), { saleId: first.saleId, method: 'cash', amountAed: 25_000 })
    expect(await reportsOn(h, first.saleId)).toHaveLength(1)
    await addDealerPayment(sales(h), { saleId: first.saleId, method: 'cash', amountAed: 5_000 })
    expect(await reportsOn(h, first.saleId)).toHaveLength(1)
  })

  it('shows the officer the draft with its trigger, its source and a deadline that is not confirmed', async () => {
    const h = await seededHarness()
    const at = await sale(h, { name: 'Demo Cash Buyer', amountAed: 55_000, method: 'cash' })
    const view = await dealerSaleForOfficer(officer(h), { saleId: at.saleId })
    const [report] = view.reports
    expect(report?.type).toBe('DPMSR')
    expect(report?.deadline).toEqual({ kind: 'not_confirmed', openQuestion: 40 })
    expect(report?.triggers[0]?.source).toMatchObject({ kind: 'confirmed', requirementId: 'DP-192' })
    const queue = await dealerQueue(officer(h))
    expect(queue.reports.some((item) => item.sale?.saleId === at.saleId && item.type === 'DPMSR')).toBe(true)
  })
})

describe('no tipping off', () => {
  it('gives sales staff the same answer, the same words and the same events for a sale at the report amount and one below it', async () => {
    const h = await seededHarness()
    const at = await sale(h, { name: 'Demo Cash Buyer', amountAed: 55_000, method: 'cash' })
    const under = await sale(h, { name: 'Demo Small Buyer', amountAed: 20_000, method: 'cash' })
    expect(Object.keys(at)).toEqual(Object.keys(under))

    const atView = await dealerSaleForSales(sales(h), { saleId: at.saleId })
    const underView = await dealerSaleForSales(sales(h), { saleId: under.saleId })
    expect(shape(atView)).toEqual(shape(underView))
    expect(atView.sale.status).toBe('with_compliance')

    const home = await dealerSalesHome(sales(h))
    const customers = await dealerCustomersForSales(sales(h))
    const customer = await dealerCustomerForSales(sales(h), { customerId: at.customerId })
    for (const value of [atView, home, customers, customer]) expect(JSON.stringify(value)).not.toMatch(REPORT_WORDS)

    const events = (await sales(h).store.events.list(sales(h).caller as never, DEALER)) as EventRecord[]
    expect(events.some((event) => event.officerOnly)).toBe(false)
    expect(await sales(h).store.reports.list(sales(h).caller as never, DEALER)).toEqual([])
    expect(await sales(h).store.riskAssessments.list(DEALER)).toEqual([])
    expect((await sales(h).store.parties.get(DEALER, at.customerId))?.riskRating).toBeNull()
  })

  it('keeps every officer view and every supplier step closed to sales staff', async () => {
    const h = await seededHarness()
    const { dealer } = h.seed
    const refused = [
      dealerQueue(sales(h)),
      dealerSaleForOfficer(sales(h), { saleId: dealer.saleCash }),
      dealerCustomersForOfficer(sales(h)),
      suppliersForOfficer(sales(h)),
      supplierFileForOfficer(sales(h), { supplierId: dealer.supplier }),
      openSupplierFile(sales(h), { kind: 'company', displayName: 'Demo Sneaky Supplier' }),
      recordSupplierCheck(sales(h), { supplierId: dealer.supplier, requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'x' }),
      assessDealerRisk(sales(h), { partyId: dealer.supplier, context: 'supplier' }),
      recordDecision(sales(h), { subjectType: 'deal', subjectId: dealer.saleCash, decision: 'proceed', reason: 'x' }),
    ]
    for (const attempt of refused) expect(await code(attempt)).toBe('not_permitted')
  })

  it('shows sales staff their own sales only', async () => {
    const h = await seededHarness()
    const byOfficer = await recordDealerSale(officer(h), { newCustomer: { kind: 'individual', displayName: 'Demo Officer Customer' }, goods: 'Silver tray', amountAed: 4_000, method: 'cash' })
    expect(await code(dealerSaleForSales(sales(h), { saleId: byOfficer.saleId }))).toBe('not_found')
    expect((await dealerSalesHome(sales(h))).sales.some((item) => item.saleId === byOfficer.saleId)).toBe(false)
    expect((await dealerSalesHome(officer(h))).sales.some((item) => item.saleId === byOfficer.saleId)).toBe(true)
  })
})

describe('sales', () => {
  it('records a sale for a returning customer, and refuses a customer from someone else’s sale', async () => {
    const h = await seededHarness()
    const first = await sale(h, { name: 'Demo Returning', amountAed: 3_000, method: 'cash' })
    const again = await recordDealerSale(sales(h), { customerId: first.customerId, goods: 'Gold earrings', amountAed: 2_500, method: 'cash' })
    expect(again.customerId).toBe(first.customerId)
    const other = await recordDealerSale(officer(h), { newCustomer: { kind: 'individual', displayName: 'Demo Not Yours' }, goods: 'Gold', amountAed: 1_000, method: 'cash' })
    expect(await code(recordDealerSale(sales(h), { customerId: other.customerId, goods: 'Gold', amountAed: 1_000, method: 'cash' }))).toBe('not_found')
    expect(await code(recordDealerSale(sales(h), { goods: 'Gold', amountAed: 1_000, method: 'cash' }))).toBe('invalid_input')
    expect(await code(recordDealerSale(sales(h), { newCustomer: { kind: 'individual', displayName: 'Demo X' }, goods: '', amountAed: 1_000, method: 'cash' }))).toBe('invalid_input')
  })

  it('leaves an event for the sale, the customer and the payment', async () => {
    const h = await seededHarness()
    const made = await sale(h, { name: 'Demo Evented', amountAed: 1_000, method: 'cash' })
    const events = (await officer(h).store.events.list(officer(h).caller as never, DEALER)) as EventRecord[]
    expect(events.some((event) => event.subjectId === made.saleId && event.kind === 'deal.created')).toBe(true)
    expect(events.some((event) => event.subjectId === made.customerId && event.kind === 'party.added')).toBe(true)
    expect(events.filter((event) => event.kind === 'payment.recorded').length).toBeGreaterThan(0)
    for (const event of events) expect(`${event.summary}`).not.toContain('Demo Evented')
  })
})

describe('the officer', () => {
  it('sees the seeded dealer report drafts in the queue, and none for the sale below the amount', async () => {
    const h = await seededHarness()
    const { dealer } = h.seed
    const queue = await dealerQueue(officer(h))
    const saleIds = queue.reports.map((item) => item.sale?.saleId)
    expect(saleIds).toEqual(expect.arrayContaining([dealer.saleCash, dealer.saleEntityWire]))
    expect(saleIds).not.toContain(dealer.saleBelowThreshold)
    expect(queue.salesWaiting.map((item) => item.sale.saleId)).not.toContain(dealer.saleCleared)
    expect(queue.counts.reportsOpen).toBe(queue.reports.length)
  })

  it('reads a customer with identity, ownership gaps, the pack’s risk options and the decisions', async () => {
    const h = await seededHarness()
    const { dealer } = h.seed
    const cleared = await dealerSaleForOfficer(officer(h), { saleId: dealer.saleCleared })
    expect(cleared.sale.status).toBe('cleared')
    const customerId = cleared.customers[0]?.customerId ?? ''
    const view = await dealerCustomerForOfficer(officer(h), { customerId })
    expect(view.identity).toBe('passed')
    expect(view.risk?.rating).toBe('low')
    expect(view.riskOptions.observations.length).toBeGreaterThan(0)
    expect(view.riskOptions.redFlags.flatMap((group) => group.flags).every((flag) => flag.source.kind === 'confirmed')).toBe(true)
    const company = await dealerSaleForOfficer(officer(h), { saleId: dealer.saleEntityWire })
    const entity = await dealerCustomerForOfficer(officer(h), { customerId: company.customers[0]?.customerId ?? '' })
    expect(entity.missing.length).toBeGreaterThan(0)
    expect((await dealerCustomersForOfficer(officer(h))).length).toBeGreaterThanOrEqual(4)
  })

  it('assesses risk from the pack’s own observations and red flags, and refuses ones from the other file', async () => {
    const h = await seededHarness()
    const made = await sale(h, { name: 'Demo Risky Buyer', amountAed: 70_000, method: 'cash' })
    const assessed = await assessDealerRisk(officer(h), { partyId: made.customerId, context: 'customer', observations: ['adverse_media'], redFlags: ['dpms.flag.requests.3'] })
    expect(['medium', 'high']).toContain(assessed.rating)
    const view = await dealerCustomerForOfficer(officer(h), { customerId: made.customerId })
    expect(view.risk?.recordedFlags).toEqual(['dpms.flag.requests.3'])
    expect(view.risk?.recordedObservations).toEqual(['adverse_media'])
    expect(view.risk?.reasons.some((reason) => reason.factorId === 'dpms.cash_payment')).toBe(true)
    expect(await code(assessDealerRisk(officer(h), { partyId: made.customerId, context: 'customer', observations: ['supply_chain_location_risk'] }))).toBe('invalid_input')
    expect(await code(assessDealerRisk(officer(h), { partyId: made.customerId, context: 'customer', redFlags: ['dpms.flag.sourcing_supplier.1'] }))).toBe('invalid_input')
    expect((await officer(h).store.parties.get(DEALER, made.customerId))?.riskRating).toBeNull()
  })

  it('decides through the named officer only', async () => {
    const h = await seededHarness()
    const made = await sale(h, { name: 'Demo Declined Buyer', amountAed: 60_000, method: 'cash' })
    await recordDecision(officer(h), { subjectType: 'deal', subjectId: made.saleId, decision: 'decline', reason: 'Demo reason: the customer would not show identity.' })
    expect((await dealerSaleForSales(sales(h), { saleId: made.saleId })).sale.status).toBe('declined')
    const view = await dealerSaleForOfficer(officer(h), { saleId: made.saleId })
    expect(view.decisions[0]).toMatchObject({ decision: 'decline', officer: { kind: 'person', name: 'Rashid Demo' } })
    /* The brokerage's officer is not this dealer's officer. */
    expect(await code(Promise.resolve().then(() => recordDecision(h.as('officer', DEALER), { subjectType: 'deal', subjectId: made.saleId, decision: 'proceed', reason: 'x' })))).not.toBe('ok')
  })
})

describe('the dealer report, after the draft', () => {
  it('lets the named officer mark it ready and record the filing, and keeps sales staff out', async () => {
    const h = await seededHarness()
    const at = await sale(h, { name: 'Demo Filed Buyer', amountAed: 80_000, method: 'cash' })
    const [draft] = (await dealerSaleForOfficer(officer(h), { saleId: at.saleId })).reports
    const reportId = draft?.reportId ?? ''
    expect(await code(markReportReady(sales(h), { reportId }))).toBe('not_permitted')
    await markReportReady(officer(h), { reportId })
    await markReportFiled(officer(h), { reportId, goamlReference: 'DEMO-GOAML-REF-0001', filedOn: '2026-12-08' })
    const [filed] = (await dealerSaleForOfficer(officer(h), { saleId: at.saleId })).reports
    expect(filed).toMatchObject({ status: 'filed', goamlReference: 'DEMO-GOAML-REF-0001' })
    expect((await dealerQueue(officer(h))).reports.some((item) => item.reportId === reportId)).toBe(false)
    expect(JSON.stringify(await dealerSaleForSales(sales(h), { saleId: at.saleId }))).not.toMatch(REPORT_WORDS)
  })

  it('lets the officer raise a suspicion on a sale below the amount, which sales staff never see', async () => {
    const h = await seededHarness()
    const under = await sale(h, { name: 'Demo Odd Buyer', amountAed: 9_000, method: 'cash' })
    const before = shape(await dealerSaleForSales(sales(h), { saleId: under.saleId }))
    await flagSuspicion(officer(h), { reportType: 'STR', dealId: under.saleId, reason: 'Demo reason: the customer asked to split the payment.' })
    expect((await reportsOn(h, under.saleId)).map((item) => item.type)).toEqual(['STR'])
    expect(shape(await dealerSaleForSales(sales(h), { saleId: under.saleId }))).toEqual(before)
  })
})

describe('gold supplier files', () => {
  it('lists every requirement with its citation, and the parts not confirmed with their open question', async () => {
    const h = await seededHarness()
    const file = await supplierFileForOfficer(officer(h), { supplierId: h.seed.dealer.supplier })
    expect(file.requirements.map((item) => item.id)).toEqual(supplierRequirements().map((item) => item.id))
    for (const item of file.requirements) expect(item.source).toMatchObject({ kind: 'confirmed', requirementId: expect.stringMatching(/^GS-\d{3}$/) })
    expect(file.notConfirmed.map((item) => item.openQuestion)).toEqual(expect.arrayContaining([45, 86]))
    expect(file.documents.map((item) => item.reference)).toEqual(['DEMO-COO-0001', 'DEMO-ASSAY-0001'])
    expect(file.origin?.goldForm).toBe('melted_recyclable')
    expect(file.progress.couldNotComplete).toEqual(['supplier_check.payments'])
    expect(file.documentSource).toMatchObject({ requirementId: 'GS-036' })
  })

  it('appends every entry and never rewrites one', async () => {
    const h = await seededHarness()
    const { supplierId } = await openSupplierFile(officer(h), { kind: 'company', displayName: 'Demo Bullion Source Ltd', country: 'ch' })
    const before = (await officer(h).store.riskAssessments.list(DEALER)).length
    await recordSupplierCheck(officer(h), { supplierId, requirementId: 'supplier_check.each_supply', outcome: 'could_not_complete', note: 'Demo note: first try.' })
    await recordSupplierCheck(officer(h), { supplierId, requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'Demo note: done on the second shipment.' })
    await recordSupplierOrigin(officer(h), { supplierId, goldForm: 'large_scale_mined', description: 'Demo description.', originCountry: 'ch' })
    await addCustodyDocument(officer(h), { supplierId, kind: 'shipping_document', reference: 'DEMO-AWB-0001' })
    expect((await officer(h).store.riskAssessments.list(DEALER)).length).toBe(before + 4)
    const file = await supplierFileForOfficer(officer(h), { supplierId })
    const step = file.requirements.find((item) => item.id === 'supplier_check.each_supply')
    expect(step?.latest?.outcome).toBe('done')
    expect(step?.entries).toBe(2)
    expect(file.supplier.country).toBe('CH')
    expect(file.origin?.originCountry).toBe('CH')
    expect((await suppliersForOfficer(officer(h))).suppliers.map((item) => item.name)).toContain('Demo Bullion Source Ltd')
  })

  it('gives the supplier file a spine of its own officer-only events, newest first (brief 6.7)', async () => {
    const h = await seededHarness()
    const { supplierId } = await openSupplierFile(officer(h), { kind: 'company', displayName: 'Demo Spine Refiner Ltd', country: 'ch' })
    await recordSupplierOrigin(officer(h), { supplierId, goldForm: 'large_scale_mined', description: 'Demo description.', originCountry: 'ch' })
    await addCustodyDocument(officer(h), { supplierId, kind: 'shipping_document', reference: 'DEMO-AWB-0002' })
    const file = await supplierFileForOfficer(officer(h), { supplierId })
    expect(file.spine.map((entry) => entry.summary)).toEqual(['Chain of custody document added', 'Origin of gold recorded', 'Supplier file opened', 'Supplier added'])
    for (const entry of file.spine) expect(entry.hash).toMatch(/^[0-9a-f]{64}$/)
    const events = (await officer(h).store.events.list(officer(h).caller as never, DEALER)) as EventRecord[]
    const ours = events.filter((event) => event.subjectId === supplierId)
    expect(ours.length).toBe(4)
    expect(ours.every((event) => event.officerOnly)).toBe(true)
    const seeded = await supplierFileForOfficer(officer(h), { supplierId: h.seed.dealer.supplier })
    const mine = new Set(file.spine.map((entry) => entry.hash))
    expect(seeded.spine.length).toBeGreaterThan(0)
    expect(seeded.spine.filter((entry) => mine.has(entry.hash))).toEqual([])
  })

  it('refuses an unknown step, a party with no supplier file, and a customer being scored as a supplier only with supplier facts', async () => {
    const h = await seededHarness()
    const { dealer } = h.seed
    expect(await code(recordSupplierCheck(officer(h), { supplierId: dealer.supplier, requirementId: 'made_up', outcome: 'done', note: 'x' }))).toBe('invalid_input')
    expect(await code(supplierFileForOfficer(officer(h), { supplierId: (await dealerSaleForOfficer(officer(h), { saleId: dealer.saleCash })).customers[0]?.customerId ?? '' }))).toBe('not_found')
    const scored = await assessDealerRisk(officer(h), { partyId: dealer.supplier, context: 'supplier', observations: ['supply_chain_location_risk'], redFlags: ['dpms.flag.sourcing_supplier.3'] })
    expect(scored.score).toBeGreaterThan(0)
    expect((await supplierFileForOfficer(officer(h), { supplierId: dealer.supplier })).risk?.recordedFlags).toEqual(['dpms.flag.sourcing_supplier.3'])
  })

  it('lets the named officer decide on a supplier, and nobody else', async () => {
    const h = await seededHarness()
    const { dealer } = h.seed
    await recordDecision(officer(h), { subjectType: 'party', subjectId: dealer.supplier, decision: 'hold', reason: 'Demo reason: waiting for the cash payments to be explained.' })
    expect((await supplierFileForOfficer(officer(h), { supplierId: dealer.supplier })).decisions[0]?.decision).toBe('hold')
    expect(await code(recordDecision(sales(h), { subjectType: 'party', subjectId: dealer.supplier, decision: 'proceed', reason: 'x' }))).toBe('not_permitted')
  })
})
