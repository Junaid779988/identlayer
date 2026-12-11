/**
 * Adds what e2e/desk-sector.spec.ts needs to a freshly seeded local store
 * (desk pass, 11 December 2026), after scripts/dealer-match-fixtures.ts and
 * scripts/sector-console-fixtures.ts:
 *
 *  - the desk's managed officer (Fatima Demo) is named as the desk officer of
 *    the demo dealer (Demo Gold and Gems, ae.dpms) and the demo corporate
 *    services provider (ae.csp), so the desk's client console opens for a
 *    dealer client and a provider client;
 *  - on the dealer customer's match, the dealer officer makes a call, then
 *    the list moves on and the entry changes (a later screening with another
 *    list version hash and another entry hash), so the match needs a new call;
 *  - on the provider client's match, the provider officer makes a call, then
 *    the list moves on with the entry unchanged, so the call stands and is
 *    shown as made against the earlier list version.
 *
 * Calls go through recordMatchDecision as each organisation's own officer.
 * The screenings are written straight to the store, as the other two
 * fixtures do, since the demo lists hold no entry near these names. Writes
 * `desk-sector-fixtures.json` to the data directory. Local mode only.
 * Everything it creates is fake. Kept out of the seed so the demo's counts do
 * not move.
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
import { assignDeskOfficer, dealerSaleForOfficer, recordMatchDecision, matchForReview } from '../src/server/usecases'

/** The entry as the officer's review draws it: a call names the entry its officer read (leftovers pass). */
async function readEntry<T extends { partyId: string; listEntryReference: string }>(ctx: Parameters<typeof matchForReview>[0], input: T): Promise<T & { listEntryHash: string }> {
  return { ...input, listEntryHash: (await matchForReview(ctx, { partyId: input.partyId, listEntryReference: input.listEntryReference })).listEntryHash }
}


export interface DeskSectorFixtures {
  dealer: { orgName: string; saleId: string; customerId: string; customerName: string; listEntryReference: string; earlierVersion: string; laterVersion: string }
  csp: { orgName: string; engagementId: string; clientPartyId: string; clientName: string; listEntryReference: string; earlierVersion: string; laterVersion: string }
}

const MANAGED = 'user-demo-managed-officer'
const EARLIER = 'e'.repeat(64)
const LATER = 'd'.repeat(64)
const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The desk sector fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const seed = JSON.parse(fs.readFileSync(path.join(dir, 'seed.json'), 'utf8')) as { dealer: Record<string, string> }
  const dealerMatches = JSON.parse(fs.readFileSync(path.join(dir, 'dealer-match-fixtures.json'), 'utf8')) as { listEntryReference: string; customer: { customerId: string; customerName: string } }
  const sector = JSON.parse(fs.readFileSync(path.join(dir, 'sector-console-fixtures.json'), 'utf8')) as { listEntryReference: string; csp: { engagementId: string; clientPartyId: string; clientName: string } }
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const as = (id: PersonaId, orgType: string) => {
    const person = PERSONAS.find((item) => item.id === id)
    if (person === undefined) throw new Error(`The demo person ${id} is missing`)
    return buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now: new Date(), system }, { userId: person.userId, orgId: person.orgId, role: person.role, orgType: orgType as never })
  }

  /* The desk's managed officer, named for both clients, by the platform team as on /admin/desks. */
  const admin = as('platform-admin', DEMO_ORGS.platform.type)
  for (const client of [DEMO_ORGS.dealer, DEMO_ORGS.csp]) {
    await assignDeskOfficer(admin, { managedOrgId: DEMO_ORGS.desk.id, clientOrgId: client.id, userId: MANAGED, assignment: 'named', reason: 'Demo: desk sector browser test' })
  }

  const rescreen = async (org: string, partyId: string, reference: string, version: string, entryHash: string, entryName: string): Promise<void> => {
    const name = (await host.store.parties.get(org, partyId))?.displayName ?? ''
    const match: CandidateMatch = { partyId, listId: 'demo-list', listVersionHash: version, listEntryRef: reference, listEntryHash: entryHash, score: 0.84, nameScore: 0.84, band: 'possible', matchedPartyName: name, matchedEntryName: entryName, reasons: [] }
    await host.store.screenings.insert(org, { partyId, listId: 'demo-list', listVersionHash: version, result: 'possible_match', matches: [match] })
  }

  /* Dealer: a call, then the entry changes on a later list version. */
  const dealerOfficer = as('dealer-officer', DEMO_ORGS.dealer.type)
  await recordMatchDecision(dealerOfficer, await readEntry(dealerOfficer, { partyId: dealerMatches.customer.customerId, listEntryReference: dealerMatches.listEntryReference, decision: 'false_positive', reason: 'Demo: the passport shows another date of birth.' }))
  await pause()
  await rescreen(DEMO_ORGS.dealer.id, dealerMatches.customer.customerId, dealerMatches.listEntryReference, LATER, 'c'.repeat(64), 'Demo Shared Entry, amended')

  /* Provider: a call, then a later list version with the entry unchanged. */
  const cspOfficer = as('csp-officer', DEMO_ORGS.csp.type)
  await recordMatchDecision(cspOfficer, await readEntry(cspOfficer, { partyId: sector.csp.clientPartyId, listEntryReference: sector.listEntryReference, decision: 'false_positive', reason: 'Demo: a different nationality on the passport.' }))
  await pause()
  await rescreen(DEMO_ORGS.csp.id, sector.csp.clientPartyId, sector.listEntryReference, LATER, 'f'.repeat(64), 'Demo Provider Entry')

  const saleId = seed.dealer['saleEntityWire']
  if (saleId === undefined) throw new Error('The seed has no dealer wire sale')
  await dealerSaleForOfficer(dealerOfficer, { saleId })
  const orgName = async (id: string): Promise<string> => (await host.store.organisations.get(id))?.name ?? ''
  const fixtures: DeskSectorFixtures = {
    dealer: { orgName: await orgName(DEMO_ORGS.dealer.id), saleId, customerId: dealerMatches.customer.customerId, customerName: dealerMatches.customer.customerName, listEntryReference: dealerMatches.listEntryReference, earlierVersion: EARLIER, laterVersion: LATER },
    csp: { orgName: await orgName(DEMO_ORGS.csp.id), engagementId: sector.csp.engagementId, clientPartyId: sector.csp.clientPartyId, clientName: sector.csp.clientName, listEntryReference: sector.listEntryReference, earlierVersion: EARLIER, laterVersion: LATER },
  }
  fs.writeFileSync(path.join(dir, 'desk-sector-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Desk sector fixtures written.')
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
