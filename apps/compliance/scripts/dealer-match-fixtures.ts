/**
 * Adds what e2e/dealer-matches.spec.ts needs to a freshly seeded local store
 * (matches pass, 10 December 2026): on the demo dealer's company customer
 * (the seed's wire sale) and on a new supplier file, "Demo Shared Refiner
 * Ltd", the file's own party and an owner recorded beneath it each have one
 * possible match on the same list entry. The supplier is opened through the
 * use case as the demo dealer officer; the owners and screening rows are
 * written straight to the store, since the demo lists hold no entry near these
 * names. Writes `dealer-match-fixtures.json` to the data directory. Local mode
 * only. Everything it creates is fake.
 *
 * Kept out of the seed so the demo's counts, which other tests rely on, do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CandidateMatch } from '@identlayer/core'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { dealerSaleForOfficer, openSupplierFile } from '../src/server/usecases'

export interface DealerMatchFixtures {
  listEntryReference: string
  customer: { customerId: string; customerName: string; ownerId: string; ownerName: string }
  supplier: { supplierId: string; supplierName: string; ownerId: string; ownerName: string }
}

export const DEALER_MATCH_REFERENCE = 'DEMO-LIST-ENTRY-0042'

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The dealer match fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const seed = JSON.parse(fs.readFileSync(path.join(dir, 'seed.json'), 'utf8')) as { dealer: Record<string, string> }
  const officer = PERSONAS.find((persona) => persona.id === 'dealer-officer')
  if (officer === undefined) throw new Error('The demo dealer officer is missing')
  const ctx = buildUserCtx(
    { store: host.store, gateways: createLocalGateways(dir), baseUrl: baseUrl(), now: new Date(), system: createSystemPort(host.store) },
    { userId: officer.userId, orgId: officer.orgId, role: officer.role, orgType: DEMO_ORGS.dealer.type },
  )
  const org = DEMO_ORGS.dealer.id

  const screened = async (partyId: string, name: string): Promise<void> => {
    const match: CandidateMatch = {
      partyId,
      listId: 'demo-list',
      listVersionHash: 'e'.repeat(64),
      listEntryRef: DEALER_MATCH_REFERENCE,
      listEntryHash: 'f'.repeat(64),
      score: 0.84,
      nameScore: 0.84,
      band: 'possible',
      matchedPartyName: name,
      matchedEntryName: 'Demo Shared Entry',
      reasons: [],
    }
    await host.store.screenings.insert(org, { partyId, listId: 'demo-list', listVersionHash: 'e'.repeat(64), result: 'possible_match', matches: [match] })
  }
  const ownerBeneath = async (parentId: string, displayName: string): Promise<string> => {
    const owner = await host.store.parties.insert(org, { kind: 'individual', displayName, residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'invited' })
    await host.store.partyLinks.insert(org, { parentPartyId: parentId, childPartyId: owner.id, role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false })
    return owner.id
  }

  const saleId = seed.dealer['saleEntityWire']
  if (saleId === undefined) throw new Error('The seed has no dealer wire sale')
  const sale = await dealerSaleForOfficer(ctx, { saleId })
  const customerId = sale.customers[0]?.customerId
  if (customerId === undefined) throw new Error('The wire sale has no customer')
  const customerName = (await host.store.parties.get(org, customerId))?.displayName ?? ''
  const customerOwnerName = 'Demo Shared Owner'
  const customerOwnerId = await ownerBeneath(customerId, customerOwnerName)
  await screened(customerId, customerName)
  await screened(customerOwnerId, customerOwnerName)

  const supplierName = 'Demo Shared Refiner Ltd'
  const { supplierId } = await openSupplierFile(ctx, { kind: 'company', displayName: supplierName, country: 'CH' })
  const supplierOwnerName = 'Demo Shared Refiner Owner'
  const supplierOwnerId = await ownerBeneath(supplierId, supplierOwnerName)
  await screened(supplierId, supplierName)
  await screened(supplierOwnerId, supplierOwnerName)

  const fixtures: DealerMatchFixtures = {
    listEntryReference: DEALER_MATCH_REFERENCE,
    customer: { customerId, customerName, ownerId: customerOwnerId, ownerName: customerOwnerName },
    supplier: { supplierId, supplierName, ownerId: supplierOwnerId, ownerName: supplierOwnerName },
  }
  fs.writeFileSync(path.join(dir, 'dealer-match-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Dealer match fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
