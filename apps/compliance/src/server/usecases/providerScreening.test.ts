import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { addParty, copyProviderDocuments, createDeal, recordPayment, refreshProviderScreening, startVerification, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness
let partyId: string
let dealId: string

beforeEach(async () => {
  h = await seededHarness()
  const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Provider Court', unit: '5', tenure: 'freehold', priceAed: 900_000 })
  dealId = deal.id
  const { party } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Provider Buyer' })
  partyId = party.id
  await startVerification(h.as('agent'), { partyId })
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
  return 'no error'
}

describe('refreshProviderScreening', () => {
  it('is for the system and officers, never an agent', async () => {
    expect(await code(refreshProviderScreening(h.as('agent'), { partyId, reason: 'review' }))).toBe('not_permitted')
    expect(await refreshProviderScreening(h.as('officer'), { partyId, reason: 'review' })).toEqual({ refreshed: true })
    expect(await refreshProviderScreening(h.asSystem(REALTY, 'webhook:sumsub'), { partyId, reason: 'ongoing_aml' })).toEqual({ refreshed: true })
  })

  it('raises a monitoring alert only when a later screening brings something new', async () => {
    h.gateways.outcomes.set(partyId, 'partial_match')
    await refreshProviderScreening(h.asSystem(REALTY), { partyId, reason: 'review' })
    await refreshProviderScreening(h.asSystem(REALTY), { partyId, reason: 'ongoing_aml' })
    const officer = h.as('officer')
    const kinds = (await officer.store.events.list(officer.caller as never, REALTY, { subjectId: partyId })).map((event) => event.kind)
    expect(kinds.filter((kind) => kind === 'screening.possible_match')).toHaveLength(1)
    expect(kinds).not.toContain('screening.monitoring_alert')
  })
})

describe('copyProviderDocuments', () => {
  it('is refused to an agent, for an unknown report, and where the provider holds no documents', async () => {
    await recordPayment(h.as('agent'), { dealId, payerPartyId: partyId, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
    const officer = h.as('officer')
    const rear = (await officer.store.reports.list(officer.caller as never, REALTY, { dealId })).find((report) => report.type === 'REAR')
    expect(await code(copyProviderDocuments(h.as('agent'), { partyId, reportId: rear?.id ?? '' }))).toBe('not_permitted')
    expect(await code(copyProviderDocuments(officer, { partyId, reportId: 'DEMO-NO-REPORT' }))).toBe('not_found')
    /* The simulator holds no documents. */
    expect(await code(copyProviderDocuments(officer, { partyId, reportId: rear?.id ?? '' }))).toBe('blocked')
  })
})
