/**
 * Adds what e2e/supplier-matches.spec.ts needs to a freshly seeded local
 * store: a gold supplier file, "Demo Match Refiner Ltd", with one possible
 * match on a screening, so the supplier file lists it and the risk reason
 * resting on it links to it (sumsub pass). Run after seed:reset and before
 * the server starts, against the same IDENTLAYER_DATA_DIR. The file is opened
 * through the use case as the demo dealer officer; the screening row is
 * written straight to the store, since the demo lists hold no entry near a
 * supplier's name. Writes `supplier-match-fixtures.json` to the data
 * directory. Local mode only. Everything it creates is fake.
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
import { openSupplierFile } from '../src/server/usecases'

export interface SupplierMatchFixtures {
  supplierId: string
  listEntryReference: string
}

export const SUPPLIER_MATCH_REFERENCE = 'DEMO-LIST-ENTRY-0001'

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The supplier match fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const officer = PERSONAS.find((persona) => persona.id === 'dealer-officer')
  if (officer === undefined) throw new Error('The demo dealer officer is missing')
  const ctx = buildUserCtx(
    { store: host.store, gateways: createLocalGateways(dir), baseUrl: baseUrl(), now: new Date(), system: createSystemPort(host.store) },
    { userId: officer.userId, orgId: officer.orgId, role: officer.role, orgType: DEMO_ORGS.dealer.type },
  )
  const { supplierId } = await openSupplierFile(ctx, { kind: 'company', displayName: 'Demo Match Refiner Ltd', country: 'CH' })
  const match: CandidateMatch = {
    partyId: supplierId,
    listId: 'demo-list',
    listVersionHash: 'c'.repeat(64),
    listEntryRef: SUPPLIER_MATCH_REFERENCE,
    listEntryHash: 'd'.repeat(64),
    score: 0.86,
    nameScore: 0.86,
    band: 'possible',
    matchedPartyName: 'Demo Match Refiner Ltd',
    matchedEntryName: 'Demo Match Refinery',
    reasons: [],
  }
  await host.store.screenings.insert(DEMO_ORGS.dealer.id, { partyId: supplierId, listId: 'demo-list', listVersionHash: 'c'.repeat(64), result: 'possible_match', matches: [match] })
  const fixtures: SupplierMatchFixtures = { supplierId, listEntryReference: SUPPLIER_MATCH_REFERENCE }
  fs.writeFileSync(path.join(dir, 'supplier-match-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Supplier match fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
