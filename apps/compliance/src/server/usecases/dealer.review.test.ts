/**
 * Independent review of the dealer workspace (M12): everyone outside the
 * dealer's compliance tries to read or do what they must not.
 */
import { createSlidingWindowRateLimiter, type Caller } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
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
  dealFileForAgent,
  flagSuspicion,
  issuePartyLink,
  linkFlowView,
  markReportFiled,
  markReportReady,
  openPartyLink,
  openSupplierFile,
  partiesForAgent,
  partyForAgent,
  recordDealerSale,
  recordDecision,
  recordSupplierCheck,
  recordSupplierOrigin,
  reportsForOfficer,
  supplierFileForOfficer,
  suppliersForOfficer,
  UseCaseError,
  type Ctx,
} from './index'

const DEALER = DEMO_ORGS.dealer.id
const REPORT_WORDS = /\b(DPMSR|REAR|STR|SAR|HRCA?|CNMR|PNMR|goAML)\b|report|suspici|risk|rating|match|red flag|supplier/i

async function code(promise: Promise<unknown> | (() => Promise<unknown>)): Promise<string> {
  try {
    await (typeof promise === 'function' ? promise() : promise)
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : (error as Error).name
  }
}

async function dealerMember(h: Harness, role: Caller['role'], userId: string): Promise<Ctx> {
  await h.host.store.memberships.insert(DEALER, { userId, role, mfaRequired: false })
  return buildUserCtx(h.base(), { userId, orgId: DEALER, role, orgType: 'brokerage' })
}

function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape)
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, shape(child)]))
  if (typeof value === 'number') return 0
  if (typeof value === 'string') return /^\d{4}-\d{2}-\d{2}/.test(value) || /demo-|Demo |^[0-9a-f]{64}$|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|^https?:/i.test(value) ? 'x' : value
  return value
}

async function twoSales(h: Harness) {
  const sales = h.as('dealer-sales')
  const at = await recordDealerSale(sales, { newCustomer: { kind: 'individual', displayName: 'Demo Review At' }, goods: 'Gold bar', amountAed: 55_000, method: 'cash' })
  const under = await recordDealerSale(sales, { newCustomer: { kind: 'individual', displayName: 'Demo Review Under' }, goods: 'Gold bar', amountAed: 54_000, method: 'cash' })
  return { at, under }
}

const officerOnlyCalls = (ctx: Ctx, h: Harness) => [
  () => dealerQueue(ctx),
  () => dealerSaleForOfficer(ctx, { saleId: h.seed.dealer.saleCash }),
  () => dealerCustomersForOfficer(ctx),
  () => dealerCustomerForOfficer(ctx, { customerId: h.seed.dealer.supplier }),
  () => suppliersForOfficer(ctx),
  () => supplierFileForOfficer(ctx, { supplierId: h.seed.dealer.supplier }),
  () => openSupplierFile(ctx, { kind: 'company', displayName: 'Demo Review Supplier' }),
  () => recordSupplierOrigin(ctx, { supplierId: h.seed.dealer.supplier, goldForm: 'large_scale_mined', description: 'x' }),
  () => addCustodyDocument(ctx, { supplierId: h.seed.dealer.supplier, kind: 'other', reference: 'DEMO-X' }),
  () => recordSupplierCheck(ctx, { supplierId: h.seed.dealer.supplier, requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'x' }),
  () => assessDealerRisk(ctx, { partyId: h.seed.dealer.supplier, context: 'supplier' }),
  () => recordDecision(ctx, { subjectType: 'deal', subjectId: h.seed.dealer.saleCash, decision: 'proceed', reason: 'x' }),
  () => flagSuspicion(ctx, { reportType: 'STR', dealId: h.seed.dealer.saleCash, reason: 'x' }),
]

describe('review: people outside the dealer’s compliance', () => {
  it('refuses every officer read and write to a viewer of the dealer', async () => {
    const h = await seededHarness()
    const viewer = await dealerMember(h, 'viewer', 'user-demo-dealer-viewer-review')
    for (const call of officerOnlyCalls(viewer, h)) expect(await code(call)).not.toBe('ok')
    expect(await code(reportsForOfficer(viewer))).toBe('not_permitted')
    expect(await code(reportsForOfficer(h.as('dealer-sales')))).toBe('not_permitted')
    expect(await code(recordDealerSale(viewer, { newCustomer: { kind: 'individual', displayName: 'Demo V' }, goods: 'Gold', amountAed: 1, method: 'cash' }))).toBe('not_permitted')
  })

  it('gives a viewer the same words for a sale at the report amount and one below it, and no supplier', async () => {
    const h = await seededHarness()
    const { at, under } = await twoSales(h)
    const viewer = await dealerMember(h, 'viewer', 'user-demo-dealer-viewer-review')
    expect(shape(await dealerSaleForSales(viewer, { saleId: at.saleId }))).toEqual(shape(await dealerSaleForSales(viewer, { saleId: under.saleId })))
    for (const value of [await dealerSalesHome(viewer), await dealerCustomersForSales(viewer), await dealerCustomerForSales(viewer, { customerId: at.customerId })]) {
      expect(JSON.stringify(value)).not.toMatch(REPORT_WORDS)
    }
    expect((await partiesForAgent(viewer)).parties.map((party) => party.partyId)).not.toContain(h.seed.dealer.supplier)
    expect(await code(partyForAgent(viewer, { partyId: h.seed.dealer.supplier }))).toBe('not_found')
    expect(await code(dealerCustomerForSales(viewer, { customerId: h.seed.dealer.supplier }))).toBe('not_found')
  })

  it('keeps supplier files and other people’s sales from sales staff through the brokerage use-cases too', async () => {
    const h = await seededHarness()
    const sales = h.as('dealer-sales')
    expect(await code(partyForAgent(sales, { partyId: h.seed.dealer.supplier }))).toBe('not_found')
    expect(await code(dealerCustomerForSales(sales, { customerId: h.seed.dealer.supplier }))).toBe('not_found')
    expect(await code(recordDealerSale(sales, { customerId: h.seed.dealer.supplier, goods: 'Gold', amountAed: 1, method: 'cash' }))).toBe('not_found')
    const byOfficer = await recordDealerSale(h.as('dealer-officer'), { newCustomer: { kind: 'individual', displayName: 'Demo Officer Only' }, goods: 'Gold', amountAed: 60_000, method: 'cash' })
    expect(await code(dealFileForAgent(sales, { dealId: byOfficer.saleId }))).toBe('not_found')
    expect(await code(addDealerPayment(sales, { saleId: byOfficer.saleId, method: 'cash', amountAed: 1 }))).toBe('not_found')
    expect(await code(issuePartyLink(sales, { partyId: h.seed.dealer.supplier }))).toBe('not_found')
  })

  it('lets the dealer’s owner read compliance but never decide, file or prepare', async () => {
    const h = await seededHarness()
    const owner = await dealerMember(h, 'owner', 'user-demo-dealer-owner-review')
    expect(await code(dealerQueue(owner))).toBe('ok')
    expect(await code(supplierFileForOfficer(owner, { supplierId: h.seed.dealer.supplier }))).toBe('ok')
    const view = await dealerSaleForOfficer(owner, { saleId: h.seed.dealer.saleCash })
    expect(view.mayDecide).toBe(false)
    const reportId = view.reports[0]?.reportId ?? ''
    expect(await code(recordDecision(owner, { subjectType: 'deal', subjectId: h.seed.dealer.saleCash, decision: 'proceed', reason: 'x' }))).toBe('not_permitted')
    expect(await code(markReportReady(owner, { reportId }))).toBe('not_permitted')
    expect(await code(markReportFiled(owner, { reportId, goamlReference: 'DEMO-1', filedOn: '2026-12-08' }))).toBe('not_permitted')
    expect(await code(openSupplierFile(owner, { kind: 'company', displayName: 'Demo Owner Supplier' }))).toBe('not_permitted')
    expect(await code(recordSupplierCheck(owner, { supplierId: h.seed.dealer.supplier, requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'x' }))).toBe('not_permitted')
    expect(await code(assessDealerRisk(owner, { partyId: h.seed.dealer.supplier, context: 'supplier' }))).toBe('not_permitted')
  })

  it('refuses every dealer use-case to people of other organisations', async () => {
    const h = await seededHarness()
    for (const persona of ['agent', 'officer', 'viewer', 'developer-owner', 'platform-admin', 'managed-officer', 'csp-officer'] as const) {
      const ctx = h.as(persona)
      for (const call of officerOnlyCalls(ctx, h)) expect(await code(call), persona).not.toBe('ok')
      expect(await code(dealerSalesHome(ctx)), persona).not.toBe('ok')
      expect(await code(dealerSaleForSales(ctx, { saleId: h.seed.dealer.saleCash })), persona).not.toBe('ok')
    }
    /* Naming the dealer as the organisation in hand does not get anyone in, an unassigned managed officer included. */
    for (const persona of ['officer', 'platform-admin', 'managed-officer'] as const) {
      expect(await code(() => Promise.resolve().then(() => dealerQueue(h.as(persona, DEALER)))), persona).not.toBe('ok')
    }
  })

  it('gives the customer’s link holder the same view whether or not the sale reached the report amount', async () => {
    const h = await seededHarness()
    const { at, under } = await twoSales(h)
    const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
    const views = []
    for (const made of [at, under]) {
      const issued = await issuePartyLink(h.as('dealer-sales'), { partyId: made.customerId, dealId: made.saleId })
      const token = issued.url.split('/').pop() ?? ''
      const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'review' })
      if (!opened.ok) throw new Error(opened.reason)
      const view = await linkFlowView(h.viaLink(opened.actor))
      expect(JSON.stringify(view)).not.toMatch(/\b(DPMSR|STR|SAR|goAML)\b|report|suspici|risk|rating/i)
      views.push(shape(view))
    }
    expect(views[0]).toEqual(views[1])
  })
})
