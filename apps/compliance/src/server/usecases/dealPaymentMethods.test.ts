/**
 * Expected payment methods on a deal (brief section 8). They feed the pack's
 * payment monitoring rule, re.payment_method_change (RE-076, supported by
 * RE-031): the officer's decision screen compares them with the methods
 * actually recorded. The agent's views never carry the comparison.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { checkNewDealStep, createDeal, dealForDecision, dealStatusForAgent, recordPayment, startDeal, UseCaseError } from './index'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

const property = { type: 'sale', emirate: 'Dubai', community: 'Demo Method Gardens', unit: '7', tenure: 'freehold', priceAed: 2_000_000 } as const

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'no error'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : (error as Error).name
  }
}

describe('expected payment methods on a deal', () => {
  it('keeps the expected methods in a fixed order and refuses duplicates and unknown methods', async () => {
    const { deal } = await createDeal(h.as('agent'), { ...property, expectedPaymentMethods: ['mortgage', 'bank_transfer'] })
    expect(deal.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    const stored = await h.host.store.deals.get(h.as('agent').orgId, deal.id)
    expect(stored?.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    expect(await code(createDeal(h.as('agent'), { ...property, expectedPaymentMethods: ['cash', 'cash'] }))).toBe('invalid_input')
    expect(await code(createDeal(h.as('agent'), { ...property, expectedPaymentMethods: ['gold' as never] }))).toBe('invalid_input')
    const { deal: none } = await createDeal(h.as('agent'), property)
    expect(none.expectedPaymentMethods ?? []).toEqual([])
  })

  it('shows the officer the comparison, with the rule and its source, and flags a method nobody expected', async () => {
    const { deal } = await createDeal(h.as('agent'), { ...property, expectedPaymentMethods: ['bank_transfer'] })
    const before = await dealForDecision(h.as('officer'), { dealId: deal.id })
    expect(before.paymentMethods?.state).toBe('no_payments')
    expect(before.paymentMethods?.rule.id).toBe('re.payment_method_change')
    expect(before.paymentMethods?.rule.source).toMatchObject({ kind: 'confirmed', requirementId: 'RE-076' })

    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'bank_transfer', amountAed: 500_000, paidOn: '2026-12-08' })
    expect((await dealForDecision(h.as('officer'), { dealId: deal.id })).paymentMethods?.state).toBe('as_expected')

    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'cheque', amountAed: 250_000, paidOn: '2026-12-08' })
    const after = await dealForDecision(h.as('officer'), { dealId: deal.id })
    expect(after.paymentMethods?.state).toBe('changed')
    expect(after.paymentMethods?.unexpected).toEqual([{ method: 'cheque', payments: 1, amountAed: 250_000 }])
  })

  it('says so when no methods were expected, and never shows the comparison to the agent', async () => {
    const { deal } = await createDeal(h.as('agent'), property)
    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'cash', amountAed: 10_000, paidOn: '2026-12-08' })
    expect((await dealForDecision(h.as('officer'), { dealId: deal.id })).paymentMethods?.state).toBe('no_expectation')
    const agentView = JSON.stringify(await dealStatusForAgent(h.as('agent'), { dealId: deal.id }))
    expect(agentView).not.toMatch(/payment_method_change|unexpected|RE-076/)
  })
})

describe('the new deal wizard, checked on the server one step at a time', () => {
  it('checks only the fields of the step asked about', async () => {
    const agent = h.as('agent')
    expect(await checkNewDealStep(agent, { step: 'property', deal: { type: 'sale', emirate: 'Dubai', community: '', unit: '4', tenure: 'freehold' } })).toEqual({ ok: false, fields: ['community'] })
    expect(await checkNewDealStep(agent, { step: 'property', deal: { ...property } })).toEqual({ ok: true, fields: [] })
    expect(await checkNewDealStep(agent, { step: 'payment', deal: { priceAed: -5, expectedPaymentMethods: [] } })).toEqual({ ok: false, fields: ['priceAed'] })
    expect((await checkNewDealStep(agent, { step: 'payment', deal: { priceAed: 5, expectedPaymentMethods: ['cash', 'cash'] } })).fields).toEqual(['expectedPaymentMethods'])
    expect(await checkNewDealStep(agent, { step: 'parties', deal: { parties: [{ side: 'buyer', kind: 'individual', displayName: ' ' }] } })).toEqual({ ok: false, fields: ['parties.0'] })
    /* The review step checks the whole deal again. */
    expect((await checkNewDealStep(agent, { step: 'review', deal: {} })).ok).toBe(false)
    expect(await checkNewDealStep(agent, { step: 'review', deal: { ...property, expectedPaymentMethods: ['cash'] } })).toEqual({ ok: true, fields: [] })
  })

  it('refuses people who may not start a deal', async () => {
    expect(await code(checkNewDealStep(h.as('developer-owner'), { step: 'property', deal: { ...property } }))).not.toBe('no error')
  })

  it('starts the deal with its parties and expected methods in one write', async () => {
    const agent = h.as('agent')
    const { dealId, partyIds } = await startDeal(agent, { ...property, expectedPaymentMethods: ['mortgage'], parties: [{ side: 'buyer', kind: 'individual', displayName: 'Demo Wizard Buyer' }] })
    expect((await h.host.store.deals.get(agent.orgId, dealId))?.expectedPaymentMethods).toEqual(['mortgage'])
    expect(partyIds).toHaveLength(1)
  })

  it('leaves nothing behind when a party is refused', async () => {
    const agent = h.as('agent')
    const before = (await h.host.store.deals.list(agent.orgId)).length
    const tooMany = Array.from({ length: 9 }, (_, n) => ({ side: 'buyer' as const, kind: 'individual' as const, displayName: `Demo Party ${n}` }))
    expect(await code(startDeal(agent, { ...property, parties: tooMany }))).toBe('invalid_input')
    expect((await h.host.store.deals.list(agent.orgId)).length).toBe(before)
  })
})
