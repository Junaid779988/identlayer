/**
 * The dealer officer's risk meter (brief 6.7): each reason carries the record
 * behind it, or null for the factor row. A cash sale names one payment; the
 * officer's ticked observation names none.
 */
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { assessDealerRisk, dealerCustomerForOfficer, recordDealerSale } from './index'

describe('dealer risk reasons and their evidence', () => {
  it('points the cash reason at the sale’s payment and an observation at the factor row', async () => {
    const h = await seededHarness()
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Evidence Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold chain, 18 carat',
      reference: null,
      amountAed: 70_000,
      method: 'cash',
    })
    const officer = h.as('dealer-officer')
    await assessDealerRisk(officer, { partyId: made.customerId, context: 'customer', observations: ['adverse_media'] })
    const view = await dealerCustomerForOfficer(officer, { customerId: made.customerId })
    const reasons = view.risk?.reasons ?? []
    const payments = reasons.filter((reason) => reason.evidence?.kind === 'payment')
    expect(payments.length).toBeGreaterThan(0)
    for (const reason of payments) expect(reason.evidence).toMatchObject({ kind: 'payment', dealId: made.saleId })
    const observed = reasons.filter((reason) => reason.evidence === null)
    expect(observed.length).toBeGreaterThan(0)
  })
})
