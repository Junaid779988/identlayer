// Test fixtures. All data is fake: names contain "Demo".

import type { PartyGraph, PartyLink, PartyNode, PaymentInput, DealInput, CountryList } from './types'
import { AE_MANDATORY_SCREENING_LISTS } from '../sectors/ae-real-estate'

const ALL_LISTS = AE_MANDATORY_SCREENING_LISTS.map((list) => list.id)

export function person(id: string, overrides: Partial<PartyNode> = {}): PartyNode {
  return {
    id,
    kind: 'individual',
    displayName: `Demo Person ${id}`,
    identityVerified: true,
    screening: { listsCovered: ALL_LISTS },
    residenceCountry: 'AE',
    ...overrides,
  }
}

export function company(id: string, overrides: Partial<PartyNode> = {}): PartyNode {
  return {
    id,
    kind: 'company',
    displayName: `Demo Company ${id}`,
    identityVerified: true,
    screening: { listsCovered: ALL_LISTS },
    incorporationCountry: 'AE',
    ...overrides,
  }
}

let linkCounter = 0
export function owns(holderId: string, entityId: string, ownershipPercent: number, overrides: Partial<PartyLink> = {}): PartyLink {
  linkCounter += 1
  return {
    id: `link-${linkCounter}`,
    entityId,
    holderId,
    role: 'shareholder',
    ownershipPercent,
    controlBasis: 'shares',
    ...overrides,
  }
}

/** A fully checked individual customer. */
export function cleanIndividual(id = 'buyer'): PartyGraph {
  return { rootId: id, parties: [person(id, { sourceOfFunds: { verified: true } })], links: [] }
}

export function deal(overrides: Partial<DealInput> = {}): DealInput {
  return { id: 'deal-1', type: 'sale', tenure: 'freehold', priceAed: 2_000_000, ...overrides }
}

let paymentCounter = 0
export function payment(overrides: Partial<PaymentInput> = {}): PaymentInput {
  paymentCounter += 1
  return { id: `pay-${paymentCounter}`, dealId: 'deal-1', method: 'bank_transfer', amountAed: 100_000, ...overrides }
}

/** A made-up list for tests only. 'XX' and 'ZZ' are not real country codes. */
export const DEMO_COUNTRY_LIST: CountryList = {
  countries: ['XX', 'ZZ'],
  asOf: '2026-12-01',
  sourceName: 'Demo list for tests',
  sourceUrl: 'https://example.test/demo-list',
}
