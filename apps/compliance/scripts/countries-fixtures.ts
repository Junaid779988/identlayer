/**
 * Adds what e2e/countries.spec.ts needs to a freshly seeded local store
 * (countries pass, 11 December 2026): one deal with two companies buying,
 * each with an open link, one per screen width, so the link's identity and
 * owners steps can be walked at 390 and 1440; and one person with a country
 * of residence on record, for the officer's correction. Run after seed:reset
 * and before the server starts, against the same IDENTLAYER_DATA_DIR. It goes
 * through the use-cases as the demo agent and writes `countries-fixtures.json`
 * to the data directory. Local mode only. Everything it creates is fake.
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
import { addParty, createDeal, issuePartyLink, type Ctx } from '../src/server/usecases'

export interface CountriesFixtures {
  dealId: string
  companies: Record<'w390' | 'w1440', { partyId: string; name: string; token: string }>
  person: { partyId: string; name: string }
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The countries fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const agent = PERSONAS.find((persona) => persona.id === 'agent')
  if (agent === undefined) throw new Error('The demo agent is missing')
  const now = new Date()
  const as: Ctx = buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now, system }, { userId: agent.userId, orgId: agent.orgId, role: agent.role, orgType: DEMO_ORGS.realty.type })

  const { deal } = await createDeal(as, { type: 'sale', emirate: 'Dubai', community: 'Demo Country Heights', unit: '7', permitOrTitleReference: 'DEMO-TITLE-0707', tenure: 'freehold', priceAed: 2_300_000 })
  const company = async (name: string) => {
    const { party } = await addParty(as, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: name })
    const link = await issuePartyLink(as, { partyId: party.id, dealId: deal.id })
    return { partyId: party.id, name, token: link.token }
  }
  const { party: person } = await addParty(as, { dealId: deal.id, side: 'seller', kind: 'individual', displayName: 'Demo Seller Hollis', residenceCountry: 'GB', nationalityCountry: null })
  const fixtures: CountriesFixtures = {
    dealId: deal.id,
    companies: { w390: await company('Demo Juniper Holdings'), w1440: await company('Demo Juniper Trading') },
    person: { partyId: person.id, name: 'Demo Seller Hollis' },
  }
  fs.writeFileSync(path.join(dir, 'countries-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Countries fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
