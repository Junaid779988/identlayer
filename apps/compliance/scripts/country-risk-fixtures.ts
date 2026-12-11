/**
 * Adds what e2e/country-risk.spec.ts needs to a freshly seeded local store
 * (country pass, 11 December 2026): one deal with a buyer who lives in Iran, a
 * country MoET circular MoET/AML/002/2026 lists (CR-035), rated by the demo
 * officer, so the risk meter shows the country reason. Run after seed:reset
 * and before the server starts, against the same IDENTLAYER_DATA_DIR. It goes
 * through the use-cases, like scripts/motion-fixtures.ts, and writes the ids to
 * `country-risk-fixtures.json` in the data directory. Local mode only.
 * Everything it creates is fake.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { addParty, assessPartyRisk, createDeal, type Ctx } from '../src/server/usecases'

export interface CountryRiskFixtures {
  dealId: string
  partyId: string
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The country risk fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const as = (id: 'agent' | 'officer'): Ctx => {
    const persona = PERSONAS.find((item) => item.id === id)
    if (persona === undefined) throw new Error(`The demo ${id} is missing`)
    return buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now: new Date(), system }, { userId: persona.userId, orgId: persona.orgId, role: persona.role, orgType: DEMO_ORGS.realty.type })
  }

  const { deal } = await createDeal(as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Country Heights', unit: '1207', permitOrTitleReference: 'DEMO-TITLE-1207', tenure: 'freehold', priceAed: 2_400_000 })
  const { party } = await addParty(as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Farahani', residenceCountry: 'IR', nationalityCountry: 'AE' })
  await assessPartyRisk(as('officer'), { partyId: party.id, dealId: deal.id, onboardingChannel: 'face_to_face' })
  const fixtures: CountryRiskFixtures = { dealId: deal.id, partyId: party.id }
  fs.writeFileSync(path.join(dir, 'country-risk-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Country risk fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
