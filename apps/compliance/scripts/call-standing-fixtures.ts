/**
 * Adds what e2e/call-standing.spec.ts needs to a freshly seeded local store
 * (calls pass, 11 December 2026), after scripts/dealer-match-fixtures.ts:
 *
 *  - Demo Realty: the seed's partial call on the declined deal's buyer (Demo
 *    Buyer Volkov) stays; a later screening on the same list carries the
 *    same entry with another entry hash, so the match needs a new call.
 *  - Demo Gold and Gems: the dealer officer makes a call on the customer's
 *    own match and on the supplier's own match (the entry
 *    dealer-match-fixtures.ts set up), then the entry changes on a later
 *    list version for both, so each needs a new call.
 *
 * Calls go through recordMatchDecision as each organisation's own officer.
 * The later screenings are written straight to the store, as the other
 * fixtures do. Writes `call-standing-fixtures.json` to the data directory.
 * Local mode only. Everything it creates is fake. Kept out of the seed so the
 * demo's counts do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CandidateMatch } from '@identlayer/core'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS, type PersonaId } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { recordMatchDecision, matchForReview } from '../src/server/usecases'

/** The entry as the officer's review draws it: a call names the entry its officer read (leftovers pass). */
async function readEntry<T extends { partyId: string; listEntryReference: string }>(ctx: Parameters<typeof matchForReview>[0], input: T): Promise<T & { listEntryHash: string }> {
  return { ...input, listEntryHash: (await matchForReview(ctx, { partyId: input.partyId, listEntryReference: input.listEntryReference })).listEntryHash }
}


export interface CallStandingFixtures {
  realty: { partyId: string; partyName: string; listEntryReference: string; earlierCall: string }
  dealer: { listEntryReference: string; customerId: string; customerName: string; supplierId: string; supplierName: string }
}

const LATER = '7'.repeat(64)
const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The call standing fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const seed = JSON.parse(fs.readFileSync(path.join(dir, 'seed.json'), 'utf8')) as { deals: Record<string, string> }
  const dealerMatches = JSON.parse(fs.readFileSync(path.join(dir, 'dealer-match-fixtures.json'), 'utf8')) as {
    listEntryReference: string
    customer: { customerId: string; customerName: string }
    supplier: { supplierId: string; supplierName: string }
  }
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const as = (id: PersonaId, orgType: string) => {
    const person = PERSONAS.find((item) => item.id === id)
    if (person === undefined) throw new Error(`The demo person ${id} is missing`)
    return buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now: new Date(), system }, { userId: person.userId, orgId: person.orgId, role: person.role, orgType: orgType as never })
  }

  /* A later screening on the same list in which the entry has changed. */
  const changed = async (org: string, partyId: string, reference: string): Promise<void> => {
    const screenings = await host.store.screenings.list(org, { partyId })
    const earlier = screenings.flatMap((row) => row.matches.filter((match) => match.listEntryRef === reference).map((match) => ({ row, match }))).at(-1)
    if (earlier === undefined) throw new Error(`No screening holds ${reference}`)
    const match: CandidateMatch = { ...earlier.match, listVersionHash: LATER, listEntryHash: '8'.repeat(64), matchedEntryName: `${earlier.match.matchedEntryName}, amended` }
    await host.store.screenings.insert(org, { partyId, listId: earlier.row.listId, listVersionHash: LATER, result: 'possible_match', matches: [match] })
  }

  /* Demo Realty: the declined deal's buyer, whose partial call the seed made. */
  const declined = seed.deals['declined']
  if (declined === undefined) throw new Error('The seed has no declined deal')
  const buyer = (await host.store.dealParties.list(DEMO_ORGS.realty.id, { dealId: declined })).find((row) => row.side === 'buyer')
  if (buyer === undefined) throw new Error('The declined deal has no buyer')
  const [call] = await host.store.matchDecisions.list(DEMO_ORGS.realty.id, { partyId: buyer.partyId })
  if (call === undefined) throw new Error('The seed made no call on the declined buyer')
  await pause()
  await changed(DEMO_ORGS.realty.id, buyer.partyId, call.listEntryReference)

  /* Demo Gold and Gems: a call on the customer's and the supplier's own match, then the entry changes. */
  const dealerOfficer = as('dealer-officer', DEMO_ORGS.dealer.type)
  await recordMatchDecision(dealerOfficer, await readEntry(dealerOfficer, { partyId: dealerMatches.customer.customerId, listEntryReference: dealerMatches.listEntryReference, decision: 'false_positive', reason: 'Demo: the passport shows another date of birth.' }))
  await recordMatchDecision(dealerOfficer, await readEntry(dealerOfficer, { partyId: dealerMatches.supplier.supplierId, listEntryReference: dealerMatches.listEntryReference, decision: 'partial', reason: 'Demo: the name is close and the country could not be compared.' }))
  await pause()
  await changed(DEMO_ORGS.dealer.id, dealerMatches.customer.customerId, dealerMatches.listEntryReference)
  await changed(DEMO_ORGS.dealer.id, dealerMatches.supplier.supplierId, dealerMatches.listEntryReference)

  const fixtures: CallStandingFixtures = {
    realty: { partyId: buyer.partyId, partyName: (await host.store.parties.get(DEMO_ORGS.realty.id, buyer.partyId))?.displayName ?? '', listEntryReference: call.listEntryReference, earlierCall: call.decision },
    dealer: { listEntryReference: dealerMatches.listEntryReference, customerId: dealerMatches.customer.customerId, customerName: dealerMatches.customer.customerName, supplierId: dealerMatches.supplier.supplierId, supplierName: dealerMatches.supplier.supplierName },
  }
  fs.writeFileSync(path.join(dir, 'call-standing-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Call standing fixtures written.')
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
