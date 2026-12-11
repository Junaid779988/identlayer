/**
 * Review of the matches pass (10 December 2026): the dealer files now link
 * each match to the console's review, so the review and the call are attacked
 * here from the other side. Another organisation's officer cannot open or call
 * a dealer match by its address; the sales desk cannot list, open or call one;
 * a changed call is a new row and the file names the latest; and a confirmed
 * call on an owner beneath the customer, with the report draft it raises,
 * changes nothing the sales desk sees (no tipping off, CLAUDE.md rule 3).
 */
import type { CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  dealerCustomerForOfficer,
  dealerCustomerForSales,
  dealerSaleForOfficer,
  dealerSaleForSales,
  dealerSalesHome,
  inDealerWorkspace,
  matchesForOfficer,
  matchForReview,
  recordMatchDecision,
  UseCaseError,
  type Ctx,
} from './index'
import { readEntry } from '../../test/entry-read'

const DEALER = DEMO_ORGS.dealer.id
const REFERENCE = 'DEMO-UN-ATTACK-7'
const ENTRY = 'Demo Attack Entry'
const officer = (h: Harness): Ctx => h.as('dealer-officer')

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

async function screened(h: Harness, partyId: string, name: string): Promise<void> {
  const match: CandidateMatch = {
    partyId,
    listId: 'demo-list',
    listVersionHash: 'e'.repeat(64),
    listEntryRef: REFERENCE,
    listEntryHash: 'f'.repeat(64),
    score: 0.9,
    nameScore: 0.9,
    band: 'strong',
    matchedPartyName: name,
    matchedEntryName: ENTRY,
    reasons: [],
  }
  await h.host.store.screenings.insert(DEALER, { partyId, listId: 'demo-list', listVersionHash: 'e'.repeat(64), result: 'possible_match', matches: [match] })
}

async function customerWithMatchedOwner(h: Harness): Promise<{ saleId: string; customerId: string; ownerId: string }> {
  const saleId = h.seed.dealer.saleEntityWire
  const sale = await dealerSaleForOfficer(officer(h), { saleId })
  const customerId = sale.customers[0]?.customerId ?? ''
  const owner = await h.host.store.parties.insert(DEALER, { kind: 'individual', displayName: 'Demo Attack Owner', residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'invited' })
  await h.host.store.partyLinks.insert(DEALER, { parentPartyId: customerId, childPartyId: owner.id, role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false })
  await screened(h, owner.id, 'Demo Attack Owner')
  return { saleId, customerId, ownerId: owner.id }
}

describe('dealer match review, attacked', () => {
  it('refuses another organisation and the sales desk, by address and by action', async () => {
    const h = await seededHarness()
    const { customerId, ownerId } = await customerWithMatchedOwner(h)
    const input = { partyId: ownerId, listEntryReference: REFERENCE }
    /* The entry as the dealer's own officer reads it, so only who is calling is wrong. */
    const call = await readEntry(officer(h), { ...input, decision: 'confirmed' as const, reason: 'Demo: not this officer to call.' })

    /* A real estate officer, another dealer-less organisation: the party is not theirs. */
    for (const persona of ['officer', 'csp-officer'] as const) {
      expect(await code(matchForReview(h.as(persona), input)), persona).toBe('not_found')
      expect(await code(recordMatchDecision(h.as(persona), call)), persona).toBe('not_found')
      expect(JSON.stringify(await matchesForOfficer(h.as(persona))), persona).not.toContain(REFERENCE)
      expect(await code(dealerCustomerForOfficer(h.as(persona), { customerId })), persona).not.toBe('ok')
    }

    /* The dealer's sales desk. */
    const sales = h.as('dealer-sales')
    expect(await code(matchesForOfficer(sales))).toBe('not_permitted')
    expect(await code(matchForReview(sales, input))).toBe('not_permitted')
    expect(await code(recordMatchDecision(sales, call))).toBe('not_permitted')

    /* Nothing was recorded by any of them. */
    expect(await h.host.store.matchDecisions.list(DEALER, { partyId: ownerId })).toEqual([])
    expect((await dealerCustomerForOfficer(officer(h), { customerId })).matches.find((row) => row.partyId === ownerId)?.decision).toBeNull()
  })

  it('keeps every call: a changed call is a new row and the file names the latest', async () => {
    const h = await seededHarness()
    const { customerId, ownerId } = await customerWithMatchedOwner(h)
    await recordMatchDecision(officer(h), await readEntry(officer(h), { partyId: ownerId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: first look.' }))
    h.now = new Date(h.now.getTime() + 60_000)
    await recordMatchDecision(officer(h), await readEntry(officer(h), { partyId: ownerId, listEntryReference: REFERENCE, decision: 'partial', reason: 'Demo: a second document came in.' }))

    const rows = await h.host.store.matchDecisions.list(DEALER, { partyId: ownerId })
    expect(rows.map((row) => row.decision).sort()).toEqual(['false_positive', 'partial'])
    expect((await dealerCustomerForOfficer(officer(h), { customerId })).matches.find((row) => row.partyId === ownerId)?.decision).toBe('partial')
  })

  it('changes nothing the sales desk sees when an owner beneath the customer is a confirmed match', async () => {
    const h = await seededHarness()
    const { saleId, customerId, ownerId } = await customerWithMatchedOwner(h)
    const sales = h.as('dealer-sales')
    const seen = async () => JSON.stringify([await dealerSaleForSales(sales, { saleId }), await dealerCustomerForSales(sales, { customerId }), await dealerSalesHome(sales)])

    const before = await seen()
    const { reportIds } = await recordMatchDecision(officer(h), await readEntry(officer(h), { partyId: ownerId, listEntryReference: REFERENCE, decision: 'confirmed', reason: 'Demo: the same person as the list entry.' }))
    expect(reportIds.length).toBeGreaterThan(0)
    const after = await seen()

    expect(after).toBe(before)
    for (const word of [REFERENCE, ENTRY, 'confirmed', 'false_positive', 'match', 'report', 'Waiting for review', 'Waiting for a call']) expect(after.toLowerCase(), word).not.toContain(word.toLowerCase())
  })

  it('tells the console layout which way out to draw: the dealer pages for the dealer only', async () => {
    const h = await seededHarness()
    expect(await inDealerWorkspace(officer(h))).toBe(true)
    for (const persona of ['officer', 'csp-officer', 'auditors-officer'] as const) expect(await inDealerWorkspace(h.as(persona)), persona).toBe(false)
  })
})
